package com.kalkanvpn.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs

class MainActivity : AppCompatActivity() {

    private lateinit var store: KalkanStore
    private lateinit var contentContainer: FrameLayout
    private lateinit var navButtons: MutableMap<String, Button>
    private lateinit var headerStatus: TextView
    private lateinit var lockdownBanner: LinearLayout

    private var activeTab = "overview"
    private var showUniqueOnly = false
    private var blacklistQuery = ""
    private var whitelistQuery = ""
    private var appsQuery = ""
    private var historyQuery = ""

    private var cachedApps: List<InstalledAppItem> = emptyList()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var refreshScheduled = false

    private val timeFormat = SimpleDateFormat("HH:mm:ss", Locale("tr", "TR"))
    private val dateTimeFormat = SimpleDateFormat("dd MMM HH:mm", Locale("tr", "TR"))

    private val storeListener: () -> Unit = {
        if (!refreshScheduled) {
            refreshScheduled = true
            mainHandler.postDelayed({
                refreshScheduled = false
                if (!isFinishing && !isDestroyed) {
                    updateChrome()
                    if (activeTab == "overview" || activeTab == "blacklist" || activeTab == "whitelist") {
                        renderCurrentTab()
                    }
                }
            }, 350L)
        }
    }

    private val vpnPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            startVpnService()
        } else {
            Toast.makeText(this, "VPN izni verilmedi.", Toast.LENGTH_SHORT).show()
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        requestAndStartVpn()
    }

    private val exportBackupLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        try {
            val json = store.exportBackupJson()
            contentResolver.openOutputStream(uri)?.use { out ->
                out.write(json.toByteArray(Charsets.UTF_8))
            }
            Toast.makeText(this, "Yedek dosyası kaydedildi.", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Yedek kaydedilemedi: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    private val importBackupLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        try {
            val json = contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                ?: throw IllegalStateException("Dosya okunamadı")
            val msg = store.importBackupJson(json)
            rebuildVpnIfRunning()
            loadInstalledAppsAsync()
            renderCurrentTab()
            Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Yedek yüklenemedi: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        store = KalkanStore.getInstance(this)
        applyTheme(store.getSettings().themeMode)
        super.onCreate(savedInstanceState)

        navButtons = mutableMapOf()
        setContentView(buildRootLayout())
        updateChrome()
        renderCurrentTab()
        loadInstalledAppsAsync()
    }

    override fun onStart() {
        super.onStart()
        store.addListener(storeListener)
        updateChrome()
        renderCurrentTab()
    }

    override fun onStop() {
        store.removeListener(storeListener)
        super.onStop()
    }

    private fun applyTheme(mode: String) {
        val nightMode = when (mode) {
            "light" -> AppCompatDelegate.MODE_NIGHT_NO
            "system" -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
            else -> AppCompatDelegate.MODE_NIGHT_YES
        }
        AppCompatDelegate.setDefaultNightMode(nightMode)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun colorRes(id: Int): Int = ContextCompat.getColor(this, id)

    private fun roundedBg(fillColor: Int, strokeColor: Int? = null, radiusDp: Int = 12, strokeDp: Int = 1): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fillColor)
            cornerRadius = dp(radiusDp).toFloat()
            if (strokeColor != null) setStroke(dp(strokeDp), strokeColor)
        }
    }

    private fun buildRootLayout(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(colorRes(R.color.bg_root))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Top header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(colorRes(R.color.bg_surface))
            setPadding(dp(16), dp(12), dp(16), dp(12))
        }
        val title = TextView(this).apply {
            text = "Kalkan VPN"
            textSize = 18f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        headerStatus = TextView(this).apply {
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
        }
        header.addView(title)
        header.addView(headerStatus)
        root.addView(header)
        root.addView(divider())

        // Lockdown banner
        lockdownBanner = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = roundedBg(colorRes(R.color.accent_red_soft), colorRes(R.color.accent_red), 10)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(dp(12), dp(10), dp(12), 0) }
            visibility = View.GONE
        }
        val bannerText = TextView(this).apply {
            text = "Geçici tam kilit etkin — tüm izinler durduruldu."
            textSize = 12f
            setTextColor(colorRes(R.color.accent_red))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val unlockBtn = TextView(this).apply {
            text = "Kilidi Aç"
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
            background = roundedBg(colorRes(R.color.accent_red), radiusDp = 8)
            setPadding(dp(10), dp(6), dp(10), dp(6))
            setOnClickListener { toggleLockdown() }
        }
        lockdownBanner.addView(bannerText)
        lockdownBanner.addView(unlockBtn)
        root.addView(lockdownBanner)

        // Content container
        contentContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        root.addView(contentContainer)
        root.addView(divider())

        // Bottom navigation
        val navBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(colorRes(R.color.bg_surface))
            setPadding(dp(4), dp(4), dp(4), dp(6))
        }
        val tabs = listOf(
            "overview" to "Genel",
            "blacklist" to "Kara",
            "whitelist" to "Beyaz",
            "apps" to "Uygulama",
            "settings" to "Ayarlar"
        )
        tabs.forEach { (id, label) ->
            val btn = Button(this).apply {
                text = label
                isAllCaps = false
                textSize = 11f
                background = null
                setPadding(dp(2), dp(8), dp(2), dp(8))
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                setOnClickListener {
                    activeTab = id
                    updateChrome()
                    renderCurrentTab()
                }
            }
            navButtons[id] = btn
            navBar.addView(btn)
        }
        root.addView(navBar)
        return root
    }

    private fun divider(): View = View(this).apply {
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1))
        setBackgroundColor(colorRes(R.color.border_subtle))
    }

    private fun updateChrome() {
        val running = store.vpnRunning
        val lockdown = store.getSettings().lockdownMode
        headerStatus.text = when {
            !running -> "VPN Kapalı"
            lockdown -> "Tam Kilit"
            else -> "VPN Açık"
        }
        headerStatus.setTextColor(
            when {
                !running -> colorRes(R.color.text_secondary)
                lockdown -> colorRes(R.color.accent_red)
                else -> colorRes(R.color.accent_emerald)
            }
        )
        lockdownBanner.visibility = if (running && lockdown) View.VISIBLE else View.GONE

        navButtons.forEach { (id, btn) ->
            val selected = id == activeTab
            btn.setTextColor(colorRes(if (selected) R.color.accent_emerald else R.color.text_secondary))
            btn.setTypeface(null, if (selected) Typeface.BOLD else Typeface.NORMAL)
        }
    }

    private fun renderCurrentTab() {
        contentContainer.removeAllViews()
        val view = when (activeTab) {
            "overview" -> buildOverviewTab()
            "blacklist" -> buildBlacklistTab()
            "whitelist" -> buildWhitelistTab()
            "apps" -> buildAppsTab()
            else -> buildSettingsAndHistoryTab()
        }
        contentContainer.addView(view)
    }

    private fun scrollColumn(): Pair<ScrollView, LinearLayout> {
        val scroll = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(14), dp(14), dp(24))
        }
        scroll.addView(col)
        return scroll to col
    }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = roundedBg(colorRes(R.color.bg_surface), colorRes(R.color.border_subtle), 14)
        setPadding(dp(16), dp(16), dp(16), dp(16))
        layoutParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(12) }
    }

    private fun buildOverviewTab(): View {
        val (scroll, col) = scrollColumn()
        val running = store.vpnRunning
        val settings = store.getSettings()
        val logs = store.getLogs()
        val blockedCount = logs.count { !it.allowed }
        val allowedCount = logs.count { it.allowed }
        val whitelistActive = store.getWhitelist().count { it.enabled }
        val bypassedCount = store.getBypassedPackages().size

        val hero = card().apply { gravity = Gravity.CENTER_HORIZONTAL }
        val powerBtn = TextView(this).apply {
            text = if (running) "AÇIK\nKapat" else "KAPALI\nAç"
            gravity = Gravity.CENTER
            textSize = 16f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(if (running) R.color.accent_emerald else R.color.text_secondary))
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(colorRes(if (running) R.color.accent_emerald_soft else R.color.bg_surface_alt))
                setStroke(dp(3), colorRes(if (running) R.color.accent_emerald else R.color.border_subtle))
            }
            layoutParams = LinearLayout.LayoutParams(dp(132), dp(132)).apply {
                topMargin = dp(6)
                bottomMargin = dp(14)
            }
            setOnClickListener {
                if (running) stopVpnService() else startVpnWithPermissionCheck()
            }
        }
        val headline = TextView(this).apply {
            text = when {
                !running -> "VPN koruması kapalı"
                settings.lockdownMode -> "Geçici tam kilit etkin"
                else -> "Tüm alan adları varsayılan olarak engelleniyor"
            }
            textSize = 17f
            gravity = Gravity.CENTER
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
        }
        val sub = TextView(this).apply {
            text = when {
                !running -> "İnternet trafiği şu anda filtrelenmiyor. Korumayı açmak için yukarıdaki düğmeye dokunun."
                settings.lockdownMode -> "Beyaz liste ve uygulama istisnaları silinmeden durduruldu."
                whitelistActive == 0 -> "Beyaz liste boş. Hiçbir alan adına izin verilmiyor; kara listeden onaylayarak taşıyabilirsiniz."
                else -> "Yalnızca beyaz listedeki $whitelistActive etkin kural serbest bırakılıyor."
            }
            textSize = 13f
            gravity = Gravity.CENTER
            setTextColor(colorRes(R.color.text_secondary))
            setPadding(dp(8), dp(6), dp(8), dp(14))
        }
        val lockdownBtn = TextView(this).apply {
            text = if (settings.lockdownMode) "Kilidi Aç" else "Tümünü Kilitle"
            textSize = 13f
            gravity = Gravity.CENTER
            setTypeface(null, Typeface.BOLD)
            setTextColor(if (settings.lockdownMode) Color.WHITE else colorRes(R.color.text_primary))
            background = roundedBg(
                if (settings.lockdownMode) colorRes(R.color.accent_red) else colorRes(R.color.bg_surface_alt),
                if (settings.lockdownMode) null else colorRes(R.color.border_subtle),
                10
            )
            setPadding(dp(18), dp(10), dp(18), dp(10))
            setOnClickListener { toggleLockdown() }
        }
        hero.addView(powerBtn)
        hero.addView(headline)
        hero.addView(sub)
        hero.addView(lockdownBtn)
        col.addView(hero)

        val stats = card()
        stats.addView(statRow("Engellenen istek", blockedCount.toString(), R.color.accent_red))
        stats.addView(divider())
        stats.addView(statRow("İzin verilen istek", allowedCount.toString(), R.color.accent_emerald))
        stats.addView(divider())
        stats.addView(statRow("Kara liste satırı (maks. 10.000 FIFO)", logs.size.toString(), R.color.text_primary))
        stats.addView(divider())
        stats.addView(statRow("Etkin beyaz liste kuralı", whitelistActive.toString(), R.color.text_primary))
        stats.addView(divider())
        stats.addView(statRow("VPN dışındaki uygulama", bypassedCount.toString(), R.color.accent_sky))
        col.addView(stats)

        val note = TextView(this).apply {
            text = "Kalkan VPN tamamen bağımsızdır ve Android'in yerleşik VpnService altyapısını kullanır. Normal modda tüm DNS alan adı sorgularını varsayılan olarak engeller; Tam Kilit modunda ise tüm IPv4 ve IPv6 paketlerini doğrudan keser."
            textSize = 12f
            setTextColor(colorRes(R.color.text_secondary))
            setPadding(dp(4), dp(2), dp(4), dp(8))
        }
        col.addView(note)
        return scroll
    }

    private fun statRow(label: String, value: String, valueColor: Int): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, dp(10))
            addView(TextView(this@MainActivity).apply {
                text = label
                textSize = 13f
                setTextColor(colorRes(R.color.text_secondary))
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            })
            addView(TextView(this@MainActivity).apply {
                text = value
                textSize = 14f
                typeface = Typeface.MONOSPACE
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(colorRes(valueColor))
            })
        }
    }

    private fun buildBlacklistTab(): View {
        val (scroll, col) = scrollColumn()
        val uniqueRows = store.getUniqueDomains()
        val rawLogs = store.getLogs()

        val headerCard = card()
        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        topRow.addView(TextView(this).apply {
            text = if (showUniqueOnly) "Farklı Alan Adları (${uniqueRows.size})" else "Kara Liste (${rawLogs.size} / 10.000)"
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        })
        topRow.addView(TextView(this).apply {
            text = "Tüm Kayıtları Sil"
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.accent_red))
            setPadding(dp(8), dp(6), dp(4), dp(6))
            setOnClickListener {
                // Single-click clear per user requirement
                store.clearLogs()
                renderCurrentTab()
                Toast.makeText(this@MainActivity, "Tüm günlük kayıtları silindi.", Toast.LENGTH_SHORT).show()
            }
        })
        headerCard.addView(topRow)

        val toggleUnique = TextView(this).apply {
            text = if (showUniqueOnly) "Tüm satırlara dön (${rawLogs.size})" else "Bu ağa gelen farklı alan adları (${uniqueRows.size})"
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.accent_emerald))
            setPadding(0, dp(6), 0, dp(10))
            setOnClickListener {
                showUniqueOnly = !showUniqueOnly
                renderCurrentTab()
            }
        }
        headerCard.addView(toggleUnique)

        val searchBox = makeSearchBox("Alan adı ara...", blacklistQuery) {
            blacklistQuery = it
            renderCurrentTab()
        }
        headerCard.addView(searchBox)
        col.addView(headerCard)

        val q = blacklistQuery.trim().lowercase()
        val listCard = card()
        if (showUniqueOnly) {
            val filtered = uniqueRows.filter { q.isEmpty() || it.domain.contains(q) }.take(200)
            if (filtered.isEmpty()) {
                listCard.addView(emptyText("Kayıtlı farklı alan adı bulunmuyor."))
            } else {
                filtered.forEachIndexed { idx, row ->
                    if (idx > 0) listCard.addView(divider())
                    listCard.addView(
                        buildDomainRow(
                            domain = row.domain,
                            subline = "${row.count} istek · ${if (row.allowed) "İzin verildi" else "Engellendi"} · ${timeFormat.format(Date(row.lastSeenMs))}",
                            allowed = row.allowed
                        )
                    )
                }
            }
        } else {
            val filtered = rawLogs.filter { q.isEmpty() || it.domain.contains(q) }.take(200)
            if (filtered.isEmpty()) {
                listCard.addView(emptyText("Kara liste boş. VPN açıkken engellenen her istek burada otomatik listelenir."))
            } else {
                filtered.forEachIndexed { idx, row ->
                    if (idx > 0) listCard.addView(divider())
                    listCard.addView(
                        buildDomainRow(
                            domain = row.domain,
                            subline = "${if (row.allowed) "İzin verildi" else "Engellendi"} · ${row.reason} · ${timeFormat.format(Date(row.lastSeenMs))}",
                            allowed = row.allowed
                        )
                    )
                }
            }
        }
        col.addView(listCard)
        return scroll
    }

    private fun buildDomainRow(domain: String, subline: String, allowed: Boolean): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, dp(10))

            // Deterministic offline monogram icon
            val palette = listOf("#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#14B8A6", "#F97316")
            val bgHex = palette[abs(domain.hashCode()) % palette.size]
            val logo = TextView(this@MainActivity).apply {
                text = domain.removePrefix("www.").take(2).uppercase()
                textSize = 11f
                gravity = Gravity.CENTER
                setTypeface(null, Typeface.BOLD)
                setTextColor(Color.WHITE)
                background = roundedBg(Color.parseColor(bgHex), radiusDp = 8)
                layoutParams = LinearLayout.LayoutParams(dp(34), dp(34)).apply { rightMargin = dp(10) }
            }
            addView(logo)

            val metaCol = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            metaCol.addView(TextView(this@MainActivity).apply {
                text = domain
                textSize = 13f
                typeface = Typeface.MONOSPACE
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(colorRes(R.color.text_primary))
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            })
            metaCol.addView(TextView(this@MainActivity).apply {
                text = subline
                textSize = 11f
                setTextColor(colorRes(if (allowed) R.color.accent_emerald else R.color.text_secondary))
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            })
            addView(metaCol)

            if (!allowed) {
                addView(TextView(this@MainActivity).apply {
                    text = "Beyaz listeye taşı"
                    textSize = 11f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(colorRes(R.color.accent_emerald))
                    setPadding(dp(8), dp(8), dp(2), dp(8))
                    setOnClickListener { showConfirmWhitelistDialog(domain) }
                })
            }
        }
    }

    private fun showConfirmWhitelistDialog(domain: String) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(12), dp(20), dp(4))
        }
        box.addView(TextView(this).apply {
            text = "$domain alan adını beyaz listeye taşımak üzeresiniz. Bu işlemden sonra bu adrese erişim serbest olacaktır."
            textSize = 13f
            setTextColor(colorRes(R.color.text_secondary))
        })

        val durationLabel = TextView(this).apply {
            text = "İzin süresi"
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            setPadding(0, dp(12), 0, dp(4))
        }
        box.addView(durationLabel)

        val radioGroup = RadioGroup(this).apply { orientation = RadioGroup.HORIZONTAL }
        val options = listOf(
            null to "Kalıcı",
            15L to "15 dk",
            60L to "1 sa",
            1440L to "24 sa"
        )
        val radioIds = mutableMapOf<Int, Long?>()
        options.forEachIndexed { idx, (mins, label) ->
            val rb = RadioButton(this).apply {
                id = View.generateViewId()
                text = label
                textSize = 12f
                isChecked = idx == 0
            }
            radioIds[rb.id] = mins
            radioGroup.addView(rb)
        }
        box.addView(radioGroup)

        val noteInput = EditText(this).apply {
            hint = "İzin gerekçesi / not (isteğe bağlı)"
            textSize = 13f
        }
        box.addView(noteInput)

        val subCheck = CheckBox(this).apply {
            text = "Alt alan adlarını da dahil et (*.$domain)"
            textSize = 12f
            isChecked = store.getSettings().defaultSubdomains
        }
        box.addView(subCheck)

        AlertDialog.Builder(this)
            .setTitle("Emin misiniz?")
            .setView(box)
            .setNegativeButton("Vazgeç", null)
            .setPositiveButton("Evet, Beyaz Listeye Taşı") { _, _ ->
                val selectedMins = radioIds[radioGroup.checkedRadioButtonId]
                store.addOrUpdateWhitelist(
                    rawDomain = domain,
                    includeSubdomains = subCheck.isChecked,
                    durationMinutes = selectedMins,
                    note = noteInput.text.toString().trim()
                )
                Toast.makeText(this, "$domain beyaz listeye taşındı.", Toast.LENGTH_SHORT).show()
                renderCurrentTab()
            }
            .show()
    }

    private fun buildWhitelistTab(): View {
        val (scroll, col) = scrollColumn()
        val rules = store.getWhitelist()

        val headerCard = card()
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        top.addView(TextView(this).apply {
            text = "Beyaz Liste (${rules.count { it.enabled }} / ${rules.size})"
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        })
        if (rules.isNotEmpty()) {
            top.addView(TextView(this).apply {
                text = "Tümünü Sil"
                textSize = 12f
                setTextColor(colorRes(R.color.accent_red))
                setOnClickListener {
                    store.clearWhitelist()
                    renderCurrentTab()
                }
            })
        }
        headerCard.addView(top)
        headerCard.addView(TextView(this).apply {
            text = "Manuel ekleme yoktur; Kara Liste'den onaylayarak taşıdığınız alan adları burada yönetilir."
            textSize = 12f
            setTextColor(colorRes(R.color.text_secondary))
            setPadding(0, dp(4), 0, dp(8))
        })
        headerCard.addView(makeSearchBox("Beyaz listede ara...", whitelistQuery) {
            whitelistQuery = it
            renderCurrentTab()
        })
        col.addView(headerCard)

        val q = whitelistQuery.trim().lowercase()
        val filtered = rules.filter { q.isEmpty() || it.domain.contains(q) || it.note.lowercase().contains(q) }
        val listCard = card()
        if (filtered.isEmpty()) {
            listCard.addView(emptyText("Beyaz liste tamamen boş. VPN açıkken tüm alan adları engelleniyor."))
        } else {
            filtered.forEachIndexed { idx, rule ->
                if (idx > 0) listCard.addView(divider())
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(0, dp(10), 0, dp(10))
                }
                val sw = Switch(this).apply {
                    isChecked = rule.enabled
                    setOnCheckedChangeListener { _, _ ->
                        store.toggleWhitelistRule(rule.id)
                    }
                }
                val info = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                        leftMargin = dp(8)
                    }
                }
                info.addView(TextView(this).apply {
                    text = if (rule.includeSubdomains) "*.${rule.domain}" else rule.domain
                    textSize = 13f
                    typeface = Typeface.MONOSPACE
                    setTypeface(typeface, Typeface.BOLD)
                    setTextColor(colorRes(R.color.text_primary))
                })
                val rem = rule.expiresAtMs?.let { exp ->
                    val diffMin = ((exp - System.currentTimeMillis()) / 60_000L).coerceAtLeast(1)
                    if (diffMin >= 60) "${diffMin / 60} sa ${diffMin % 60} dk kaldı" else "$diffMin dk kaldı"
                }
                val detail = listOfNotNull(
                    if (rule.includeSubdomains) "Alt alanlar dahil" else "Tam eşleşme",
                    rem,
                    rule.note.ifBlank { null }
                ).joinToString(" · ")
                info.addView(TextView(this).apply {
                    text = detail
                    textSize = 11f
                    setTextColor(colorRes(if (rem != null) R.color.accent_amber else R.color.text_secondary))
                })
                val del = TextView(this).apply {
                    text = "Sil"
                    textSize = 12f
                    setTextColor(colorRes(R.color.accent_red))
                    setPadding(dp(10), dp(6), dp(2), dp(6))
                    setOnClickListener {
                        store.removeWhitelistRule(rule.id)
                        renderCurrentTab()
                    }
                }
                row.addView(sw)
                row.addView(info)
                row.addView(del)
                listCard.addView(row)
            }
        }
        col.addView(listCard)
        return scroll
    }

    private fun buildAppsTab(): View {
        val (scroll, col) = scrollColumn()
        val bypassed = store.getBypassedPackages()

        val headerCard = card()
        headerCard.addView(TextView(this).apply {
            text = "Uygulama İstisnaları (${bypassed.size} VPN dışında)"
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
        })
        headerCard.addView(TextView(this).apply {
            text = "Antivirüs dahil cihazınızdaki herhangi bir uygulamayı VPN tünelinin dışında bırakabilirsiniz."
            textSize = 12f
            setTextColor(colorRes(R.color.text_secondary))
            setPadding(0, dp(4), 0, dp(8))
        })
        headerCard.addView(makeSearchBox("Uygulama veya paket ara...", appsQuery) {
            appsQuery = it
            renderCurrentTab()
        })
        col.addView(headerCard)

        val q = appsQuery.trim().lowercase()
        val listCard = card()
        val items = cachedApps
            .map { it.copy(bypassed = bypassed.contains(it.packageName)) }
            .filter { q.isEmpty() || it.label.lowercase().contains(q) || it.packageName.lowercase().contains(q) }
            .sortedWith(compareByDescending<InstalledAppItem> { it.bypassed }.thenBy { it.label.lowercase() })
            .take(250)

        if (items.isEmpty()) {
            listCard.addView(emptyText(if (cachedApps.isEmpty()) "Uygulamalar yükleniyor..." else "Eşleşen uygulama bulunamadı."))
        } else {
            items.forEachIndexed { idx, app ->
                if (idx > 0) listCard.addView(divider())
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(0, dp(8), 0, dp(8))
                }
                val iconView = ImageView(this).apply {
                    layoutParams = LinearLayout.LayoutParams(dp(36), dp(36)).apply { rightMargin = dp(10) }
                    setImageDrawable(app.icon)
                }
                val meta = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                }
                meta.addView(TextView(this).apply {
                    text = app.label
                    textSize = 13f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(colorRes(R.color.text_primary))
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                })
                meta.addView(TextView(this).apply {
                    text = app.packageName
                    textSize = 11f
                    typeface = Typeface.MONOSPACE
                    setTextColor(colorRes(R.color.text_secondary))
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                })
                val sw = Switch(this).apply {
                    isChecked = app.bypassed
                    setOnCheckedChangeListener { _, _ ->
                        val added = store.toggleBypassPackage(app.packageName, app.label)
                        rebuildVpnIfRunning()
                        Toast.makeText(
                            this@MainActivity,
                            if (added) "${app.label} VPN dışında tutuldu." else "${app.label} VPN kapsamına alındı.",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
                row.addView(iconView)
                row.addView(meta)
                row.addView(sw)
                listCard.addView(row)
            }
        }
        col.addView(listCard)
        return scroll
    }

    private fun buildSettingsAndHistoryTab(): View {
        val (scroll, col) = scrollColumn()
        val s = store.getSettings()

        val settingsCard = card()
        settingsCard.addView(TextView(this).apply {
            text = "Güvenlik ve Görünüm Ayarları"
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            setPadding(0, 0, 0, dp(8))
        })

        settingsCard.addView(settingSwitch("IPv6 DNS koruması", "AAAA sorgularını engelleyerek IPv6 sızıntılarını azaltır.", s.blockIpv6Dns) { checked ->
            store.updateSettings({ it.copy(blockIpv6Dns = checked) })
            rebuildVpnIfRunning()
        })
        settingsCard.addView(divider())
        settingsCard.addView(settingSwitch("Alt alan adlarını varsayılan seç", "Kapalıyken onay penceresi yalnızca tam alan adı eşleşmesiyle başlar.", s.defaultSubdomains) { checked ->
            store.updateSettings({ it.copy(defaultSubdomains = checked) })
        })
        settingsCard.addView(divider())

        // Upstream DNS IP
        settingsCard.addView(TextView(this).apply {
            text = "Üst DNS Sunucu IP Adresi (izin verilen alan adları için)"
            textSize = 12f
            setTextColor(colorRes(R.color.text_secondary))
            setPadding(0, dp(10), 0, dp(4))
        })
        val dnsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val dnsInput = EditText(this).apply {
            setText(s.upstreamDns)
            textSize = 13f
            typeface = Typeface.MONOSPACE
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val saveDns = Button(this).apply {
            text = "Kaydet"
            isAllCaps = false
            textSize = 12f
            setOnClickListener {
                val ip = dnsInput.text.toString().trim()
                if (ip.isNotEmpty()) {
                    store.updateSettings({ it.copy(upstreamDns = ip) })
                    Toast.makeText(this@MainActivity, "DNS sunucusu güncellendi: $ip", Toast.LENGTH_SHORT).show()
                }
            }
        }
        dnsRow.addView(dnsInput)
        dnsRow.addView(saveDns)
        settingsCard.addView(dnsRow)

        settingsCard.addView(divider())
        val themeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, dp(2))
        }
        listOf("dark" to "Karanlık", "light" to "Aydınlık", "system" to "Sistem").forEach { (mode, label) ->
            val btn = Button(this).apply {
                text = label
                isAllCaps = false
                textSize = 12f
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                setOnClickListener {
                    store.updateSettings({ it.copy(themeMode = mode) })
                    applyTheme(mode)
                }
            }
            themeRow.addView(btn)
        }
        settingsCard.addView(themeRow)
        col.addView(settingsCard)

        // Backup card
        val backupCard = card()
        backupCard.addView(TextView(this).apply {
            text = "Yedekleme (Beyaz Liste + Uygulama İstisnaları + Ayarlar)"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            setPadding(0, 0, 0, dp(8))
        })
        val bRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        bRow.addView(Button(this).apply {
            text = "Yedek İndir"
            isAllCaps = false
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { rightMargin = dp(6) }
            setOnClickListener { exportBackupLauncher.launch("kalkan-vpn-yedek.json") }
        })
        bRow.addView(Button(this).apply {
            text = "Yedekten Yükle"
            isAllCaps = false
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { leftMargin = dp(6) }
            setOnClickListener { importBackupLauncher.launch(arrayOf("application/json", "*/*")) }
        })
        backupCard.addView(bRow)
        col.addView(backupCard)

        // Audit history card
        val historyCard = card()
        val audit = store.getAuditLog()
        val hTop = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        hTop.addView(TextView(this).apply {
            text = "Karar Geçmişi (${audit.size})"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(colorRes(R.color.text_primary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        })
        if (audit.isNotEmpty()) {
            hTop.addView(TextView(this).apply {
                text = "Temizle"
                textSize = 12f
                setTextColor(colorRes(R.color.accent_red))
                setOnClickListener {
                    store.clearAuditLog()
                    renderCurrentTab()
                }
            })
        }
        historyCard.addView(hTop)
        historyCard.addView(makeSearchBox("Geçmişte ara...", historyQuery) {
            historyQuery = it
            renderCurrentTab()
        })

        val q = historyQuery.trim().lowercase()
        val filteredAudit = audit.filter {
            q.isEmpty() || it.action.lowercase().contains(q) || it.target.lowercase().contains(q) || it.detail.lowercase().contains(q)
        }.take(100)

        if (filteredAudit.isEmpty()) {
            historyCard.addView(emptyText("Henüz kaydedilmiş karar yok."))
        } else {
            filteredAudit.forEachIndexed { idx, entry ->
                if (idx > 0) historyCard.addView(divider())
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(0, dp(8), 0, dp(8))
                }
                row.addView(TextView(this).apply {
                    text = "${entry.action} · ${entry.target}"
                    textSize = 12f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(colorRes(R.color.text_primary))
                })
                row.addView(TextView(this).apply {
                    text = "${entry.detail} · ${dateTimeFormat.format(Date(entry.timestampMs))}"
                    textSize = 11f
                    setTextColor(colorRes(R.color.text_secondary))
                })
                historyCard.addView(row)
            }
        }
        col.addView(historyCard)
        return scroll
    }

    private fun settingSwitch(title: String, desc: String, checked: Boolean, onChange: (Boolean) -> Unit): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, dp(10))
            val textCol = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                    rightMargin = dp(8)
                }
                addView(TextView(this@MainActivity).apply {
                    text = title
                    textSize = 13f
                    setTypeface(null, Typeface.BOLD)
                    setTextColor(colorRes(R.color.text_primary))
                })
                addView(TextView(this@MainActivity).apply {
                    text = desc
                    textSize = 11f
                    setTextColor(colorRes(R.color.text_secondary))
                })
            }
            val sw = Switch(this@MainActivity).apply {
                isChecked = checked
                setOnCheckedChangeListener { _, isChecked -> onChange(isChecked) }
            }
            addView(textCol)
            addView(sw)
        }
    }

    private fun makeSearchBox(hintText: String, initial: String, onChanged: (String) -> Unit): EditText {
        return EditText(this).apply {
            hint = hintText
            setText(initial)
            setSelection(initial.length)
            textSize = 13f
            isSingleLine = true
            setTextColor(colorRes(R.color.text_primary))
            setHintTextColor(colorRes(R.color.text_secondary))
            background = roundedBg(colorRes(R.color.bg_surface_alt), colorRes(R.color.border_subtle), 10)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(6) }

            val pending = Runnable { onChanged(text.toString()) }
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(s: Editable?) {
                    mainHandler.removeCallbacks(pending)
                    mainHandler.postDelayed(pending, 280L)
                }
            })
        }
    }

    private fun emptyText(msg: String): TextView = TextView(this).apply {
        text = msg
        textSize = 13f
        gravity = Gravity.CENTER
        setTextColor(colorRes(R.color.text_secondary))
        setPadding(dp(12), dp(24), dp(12), dp(24))
    }

    private fun toggleLockdown() {
        val next = !store.getSettings().lockdownMode
        store.updateSettings(
            { it.copy(lockdownMode = next) },
            auditAction = if (next) "Geçici tam kilit açıldı" else "Geçici tam kilit kapatıldı",
            auditDetail = if (next) "Tüm izinler ve istisnalar silinmeden durduruldu." else "Kayıtlı kurallar yeniden etkin."
        )
        rebuildVpnIfRunning()
        updateChrome()
        renderCurrentTab()
    }

    private fun startVpnWithPermissionCheck() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        requestAndStartVpn()
    }

    private fun requestAndStartVpn() {
        val intent = VpnService.prepare(this)
        if (intent != null) {
            vpnPermissionLauncher.launch(intent)
        } else {
            startVpnService()
        }
    }

    private fun startVpnService() {
        val intent = Intent(this, KalkanVpnService::class.java).apply {
            action = KalkanVpnService.ACTION_START
        }
        ContextCompat.startForegroundService(this, intent)
    }

    private fun stopVpnService() {
        val intent = Intent(this, KalkanVpnService::class.java).apply {
            action = KalkanVpnService.ACTION_STOP
        }
        startService(intent)
    }

    private fun rebuildVpnIfRunning() {
        if (store.vpnRunning) {
            val intent = Intent(this, KalkanVpnService::class.java).apply {
                action = KalkanVpnService.ACTION_REBUILD
            }
            startService(intent)
        }
    }

    private fun loadInstalledAppsAsync() {
        Thread {
            val pm = packageManager
            val apps = pm.getInstalledApplications(PackageManager.GET_META_DATA)
                .filter { it.packageName != packageName }
                .map { info ->
                    InstalledAppItem(
                        packageName = info.packageName,
                        label = pm.getApplicationLabel(info).toString(),
                        icon = try { pm.getApplicationIcon(info) } catch (_: Exception) { null },
                        isSystem = (info.flags and ApplicationInfo.FLAG_SYSTEM) != 0,
                        bypassed = false
                    )
                }
                .sortedBy { it.label.lowercase() }
            runOnUiThread {
                cachedApps = apps
                if (activeTab == "apps") renderCurrentTab()
            }
        }.start()
    }
}
