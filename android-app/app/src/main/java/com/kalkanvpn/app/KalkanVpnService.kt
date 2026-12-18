package com.kalkanvpn.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class KalkanVpnService : VpnService() {

    companion object {
        const val ACTION_START = "com.kalkanvpn.app.START_VPN"
        const val ACTION_STOP = "com.kalkanvpn.app.STOP_VPN"
        const val ACTION_REBUILD = "com.kalkanvpn.app.REBUILD_VPN"

        private const val CHANNEL_ID = "kalkan_vpn_channel"
        private const val NOTIFICATION_ID = 1001
        private const val TUN_ADDR_V4 = "10.8.0.2"
        private const val VIRTUAL_DNS_V4 = "10.8.0.1"
    }

    private lateinit var store: KalkanStore
    private var vpnInterface: ParcelFileDescriptor? = null
    private val running = AtomicBoolean(false)
    private var workerThread: Thread? = null
    private val forwardExecutor = Executors.newCachedThreadPool()
    private val handler = Handler(Looper.getMainLooper())

    private val expiryTicker = object : Runnable {
        override fun run() {
            if (!running.get()) return
            store.expireTimedRules()
            handler.postDelayed(this, 15_000L)
        }
    }

    override fun onCreate() {
        super.onCreate()
        store = KalkanStore.getInstance(this)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return when (intent?.action) {
            ACTION_STOP -> {
                stopVpn()
                START_NOT_STICKY
            }
            ACTION_REBUILD -> {
                if (running.get()) {
                    restartTunnel()
                }
                START_STICKY
            }
            else -> {
                startVpn()
                START_STICKY
            }
        }
    }

    override fun onRevoke() {
        stopVpn()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopVpn()
        forwardExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun startVpn() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        if (running.compareAndSet(false, true)) {
            store.setVpnRunning(true)
            handler.postDelayed(expiryTicker, 15_000L)
        }
        restartTunnel()
    }

    private fun restartTunnel() {
        stopWorkerOnly()
        val settings = store.getSettings()
        val builder = Builder()
            .setSession("Kalkan VPN")
            .setMtu(1500)
            .addAddress(TUN_ADDR_V4, 32)
            .addDnsServer(VIRTUAL_DNS_V4)
            .addRoute(VIRTUAL_DNS_V4, 32)

        if (settings.lockdownMode) {
            // In temporary lockdown mode, sinkhole all IPv4 and IPv6 traffic
            builder.addRoute("0.0.0.0", 0)
            builder.addAddress("fd00::2", 128)
            builder.addRoute("::", 0)
        }

        // Exclude Kalkan VPN itself so upstream DNS requests never loop
        try {
            builder.addDisallowedApplication(packageName)
        } catch (_: Exception) {
            // ignore
        }

        // Exclude any user-selected apps from the VPN tunnel
        store.getBypassedPackages().forEach { pkg ->
            if (pkg != packageName) {
                try {
                    builder.addDisallowedApplication(pkg)
                } catch (_: Exception) {
                    // package may have been uninstalled
                }
            }
        }

        val pfd = try {
            builder.establish()
        } catch (_: Exception) {
            null
        }

        if (pfd == null) {
            stopVpn()
            return
        }

        vpnInterface = pfd
        updateNotification()

        val currentPfd = pfd
        workerThread = Thread({ runPacketLoop(currentPfd) }, "kalkan-vpn-loop").apply {
            isDaemon = true
            start()
        }
    }

    private fun runPacketLoop(pfd: ParcelFileDescriptor) {
        val input = FileInputStream(pfd.fileDescriptor)
        val output = FileOutputStream(pfd.fileDescriptor)
        val buffer = ByteArray(32767)
        val writeLock = Any()

        while (running.get() && vpnInterface === pfd) {
            val length = try {
                input.read(buffer)
            } catch (_: Exception) {
                break
            }
            if (length <= 0) continue

            val query = DnsPacketEngine.parseIpv4UdpDns(buffer, length)
            if (query == null) {
                // Non-DNS packet (e.g. direct IP during lockdown) is silently dropped
                continue
            }

            val settings = store.getSettings()
            val isIpv6Query = query.queryType == 28 // AAAA
            val decision = when {
                settings.lockdownMode -> EvaluationResult(false, "Geçici tam kilit etkin")
                settings.blockIpv6Dns && isIpv6Query -> {
                    val base = store.evaluateDomain(query.domain)
                    if (!base.allowed) base else EvaluationResult(false, "IPv6 DNS koruması")
                }
                else -> store.evaluateDomain(query.domain)
            }

            store.recordTraffic(query.domain, decision.allowed, decision.reason)

            if (!decision.allowed) {
                val refused = DnsPacketEngine.buildRefusedDnsResponse(query)
                synchronized(writeLock) {
                    try {
                        output.write(refused)
                        output.flush()
                    } catch (_: Exception) {
                        // tunnel closing
                    }
                }
            } else {
                val upstreamIp = settings.upstreamDns
                forwardExecutor.execute {
                    val replyPayload = forwardDnsQuery(query.dnsPayload, upstreamIp)
                    val responsePacket = if (replyPayload != null) {
                        DnsPacketEngine.wrapIpv4Udp(
                            srcIp = query.dstIp,
                            dstIp = query.srcIp,
                            srcPort = query.dstPort,
                            dstPort = query.srcPort,
                            payload = replyPayload
                        )
                    } else {
                        DnsPacketEngine.buildRefusedDnsResponse(query)
                    }
                    synchronized(writeLock) {
                        if (running.get() && vpnInterface === pfd) {
                            try {
                                output.write(responsePacket)
                                output.flush()
                            } catch (_: Exception) {
                                // ignore write error on shutdown
                            }
                        }
                    }
                }
            }
        }
    }

    private fun forwardDnsQuery(dnsPayload: ByteArray, upstreamIp: String): ByteArray? {
        var socket: DatagramSocket? = null
        return try {
            socket = DatagramSocket()
            protect(socket)
            socket.soTimeout = 3000
            val address = InetAddress.getByName(upstreamIp)
            val request = DatagramPacket(dnsPayload, dnsPayload.size, address, 53)
            socket.send(request)

            val recvBuf = ByteArray(4096)
            val response = DatagramPacket(recvBuf, recvBuf.size)
            socket.receive(response)
            recvBuf.copyOf(response.length)
        } catch (_: Exception) {
            null
        } finally {
            try {
                socket?.close()
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    private fun stopWorkerOnly() {
        val oldPfd = vpnInterface
        vpnInterface = null
        try {
            oldPfd?.close()
        } catch (_: Exception) {
            // ignore
        }
        workerThread?.interrupt()
        workerThread = null
    }

    private fun stopVpn() {
        running.set(false)
        handler.removeCallbacks(expiryTicker)
        stopWorkerOnly()
        store.setVpnRunning(false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.vpn_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.vpn_channel_desc)
                setShowBadge(false)
            }
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }

    private fun updateNotification() {
        val nm = getSystemService(NotificationManager::class.java)
        nm?.notify(NOTIFICATION_ID, buildNotification())
    }

    private fun buildNotification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, KalkanVpnService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val settings = store.getSettings()
        val title = if (settings.lockdownMode) {
            "Kalkan VPN — Geçici tam kilit etkin"
        } else {
            "Kalkan VPN — Koruma etkin"
        }
        val text = if (settings.lockdownMode) {
            "Tüm bağlantılar silinmeden durduruldu."
        } else {
            "Yalnızca beyaz listenizdeki alan adlarına izin veriliyor."
        }

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_shield)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openIntent)
            .setOngoing(true)
            .addAction(0, getString(R.string.action_stop_vpn), stopIntent)
            .build()
    }
}
