package com.kalkanvpn.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

class KalkanStore private constructor(context: Context) {

    companion object {
        private const val PREFS_NAME = "kalkan_vpn_store_v1"
        private const val KEY_WHITELIST = "whitelist"
        private const val KEY_LOGS = "traffic_logs"
        private const val KEY_BYPASSED = "bypassed_packages"
        private const val KEY_AUDIT = "audit_log"
        private const val KEY_SETTINGS = "settings"

        const val MAX_LOG_ROWS = 10_000
        const val MAX_AUDIT_ROWS = 500

        @Volatile
        private var instance: KalkanStore? = null

        fun getInstance(context: Context): KalkanStore {
            return instance ?: synchronized(this) {
                instance ?: KalkanStore(context.applicationContext).also { instance = it }
            }
        }

        fun normalizeDomain(raw: String): String {
            var v = raw.trim().lowercase()
            if (v.startsWith("*.")) v = v.removePrefix("*.")
            v = v.trim('.')
            return v
        }
    }

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val lock = Any()
    private val listeners = mutableSetOf<() -> Unit>()

    private var whitelist: MutableList<WhitelistRule> = mutableListOf()
    private var logs: MutableList<TrafficLogEntry> = mutableListOf()
    private var bypassedPackages: MutableSet<String> = mutableSetOf()
    private var auditLog: MutableList<AuditLogEntry> = mutableListOf()
    private var settings: AppSettings = AppSettings()

    @Volatile
    var vpnRunning: Boolean = false
        private set

    init {
        loadAll()
    }

    fun addListener(listener: () -> Unit) {
        synchronized(lock) { listeners.add(listener) }
    }

    fun removeListener(listener: () -> Unit) {
        synchronized(lock) { listeners.remove(listener) }
    }

    private fun notifyListeners() {
        val snapshot = synchronized(lock) { listeners.toList() }
        snapshot.forEach { it.invoke() }
    }

    fun setVpnRunning(running: Boolean) {
        vpnRunning = running
        notifyListeners()
    }

    private fun loadAll() {
        synchronized(lock) {
            whitelist = readWhitelist()
            logs = readLogs()
            bypassedPackages = prefs.getStringSet(KEY_BYPASSED, emptySet())?.toMutableSet() ?: mutableSetOf()
            auditLog = readAudit()
            settings = readSettings()
        }
    }

    private fun readWhitelist(): MutableList<WhitelistRule> {
        val raw = prefs.getString(KEY_WHITELIST, null) ?: return mutableListOf()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<WhitelistRule>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                list.add(
                    WhitelistRule(
                        id = o.optString("id", UUID.randomUUID().toString()),
                        domain = normalizeDomain(o.optString("domain", "")),
                        includeSubdomains = o.optBoolean("includeSubdomains", false),
                        enabled = o.optBoolean("enabled", true),
                        note = o.optString("note", ""),
                        addedAtMs = o.optLong("addedAtMs", System.currentTimeMillis()),
                        expiresAtMs = if (o.isNull("expiresAtMs")) null else o.optLong("expiresAtMs")
                    )
                )
            }
            list.filter { it.domain.isNotEmpty() }.toMutableList()
        } catch (_: Exception) {
            mutableListOf()
        }
    }

    private fun saveWhitelist() {
        val arr = JSONArray()
        whitelist.forEach { r ->
            arr.put(
                JSONObject().apply {
                    put("id", r.id)
                    put("domain", r.domain)
                    put("includeSubdomains", r.includeSubdomains)
                    put("enabled", r.enabled)
                    put("note", r.note)
                    put("addedAtMs", r.addedAtMs)
                    if (r.expiresAtMs != null) put("expiresAtMs", r.expiresAtMs) else put("expiresAtMs", JSONObject.NULL)
                }
            )
        }
        prefs.edit().putString(KEY_WHITELIST, arr.toString()).apply()
    }

    private fun readLogs(): MutableList<TrafficLogEntry> {
        val raw = prefs.getString(KEY_LOGS, null) ?: return mutableListOf()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<TrafficLogEntry>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                list.add(
                    TrafficLogEntry(
                        id = o.optString("id", UUID.randomUUID().toString()),
                        domain = normalizeDomain(o.optString("domain", "")),
                        allowed = o.optBoolean("allowed", false),
                        reason = o.optString("reason", ""),
                        firstSeenMs = o.optLong("firstSeenMs", System.currentTimeMillis()),
                        lastSeenMs = o.optLong("lastSeenMs", System.currentTimeMillis())
                    )
                )
            }
            list.filter { it.domain.isNotEmpty() }.toMutableList()
        } catch (_: Exception) {
            mutableListOf()
        }
    }

    private fun saveLogs() {
        // Persist up to 2500 newest rows in SharedPreferences to avoid memory/disk spikes
        val toSave = if (logs.size > 2500) logs.subList(0, 2500) else logs
        val arr = JSONArray()
        toSave.forEach { e ->
            arr.put(
                JSONObject().apply {
                    put("id", e.id)
                    put("domain", e.domain)
                    put("allowed", e.allowed)
                    put("reason", e.reason)
                    put("firstSeenMs", e.firstSeenMs)
                    put("lastSeenMs", e.lastSeenMs)
                }
            )
        }
        prefs.edit().putString(KEY_LOGS, arr.toString()).apply()
    }

    private fun readAudit(): MutableList<AuditLogEntry> {
        val raw = prefs.getString(KEY_AUDIT, null) ?: return mutableListOf()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<AuditLogEntry>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                list.add(
                    AuditLogEntry(
                        id = o.optString("id", UUID.randomUUID().toString()),
                        timestampMs = o.optLong("timestampMs", System.currentTimeMillis()),
                        action = o.optString("action", ""),
                        target = o.optString("target", ""),
                        detail = o.optString("detail", "")
                    )
                )
            }
            list
        } catch (_: Exception) {
            mutableListOf()
        }
    }

    private fun saveAudit() {
        val arr = JSONArray()
        auditLog.take(MAX_AUDIT_ROWS).forEach { e ->
            arr.put(
                JSONObject().apply {
                    put("id", e.id)
                    put("timestampMs", e.timestampMs)
                    put("action", e.action)
                    put("target", e.target)
                    put("detail", e.detail)
                }
            )
        }
        prefs.edit().putString(KEY_AUDIT, arr.toString()).apply()
    }

    private fun readSettings(): AppSettings {
        val raw = prefs.getString(KEY_SETTINGS, null) ?: return AppSettings()
        return try {
            val o = JSONObject(raw)
            AppSettings(
                lockdownMode = o.optBoolean("lockdownMode", false),
                blockIpv6Dns = o.optBoolean("blockIpv6Dns", true),
                defaultSubdomains = o.optBoolean("defaultSubdomains", false),
                upstreamDns = o.optString("upstreamDns", "1.1.1.1").ifBlank { "1.1.1.1" },
                themeMode = o.optString("themeMode", "dark")
            )
        } catch (_: Exception) {
            AppSettings()
        }
    }

    private fun saveSettings() {
        val o = JSONObject().apply {
            put("lockdownMode", settings.lockdownMode)
            put("blockIpv6Dns", settings.blockIpv6Dns)
            put("defaultSubdomains", settings.defaultSubdomains)
            put("upstreamDns", settings.upstreamDns)
            put("themeMode", settings.themeMode)
        }
        prefs.edit().putString(KEY_SETTINGS, o.toString()).apply()
    }

    private fun saveBypassed() {
        prefs.edit().putStringSet(KEY_BYPASSED, bypassedPackages.toSet()).apply()
    }

    private fun addAuditLocked(action: String, target: String, detail: String) {
        auditLog.add(
            0,
            AuditLogEntry(
                id = UUID.randomUUID().toString(),
                timestampMs = System.currentTimeMillis(),
                action = action,
                target = target,
                detail = detail
            )
        )
        if (auditLog.size > MAX_AUDIT_ROWS) {
            auditLog = auditLog.take(MAX_AUDIT_ROWS).toMutableList()
        }
        saveAudit()
    }

    fun getWhitelist(): List<WhitelistRule> = synchronized(lock) { whitelist.toList() }
    fun getLogs(): List<TrafficLogEntry> = synchronized(lock) { logs.toList() }
    fun getBypassedPackages(): Set<String> = synchronized(lock) { bypassedPackages.toSet() }
    fun getAuditLog(): List<AuditLogEntry> = synchronized(lock) { auditLog.toList() }
    fun getSettings(): AppSettings = synchronized(lock) { settings }

    fun getUniqueDomains(): List<UniqueDomainRow> {
        synchronized(lock) {
            val map = LinkedHashMap<String, MutableList<TrafficLogEntry>>()
            for (e in logs) {
                map.getOrPut(e.domain) { mutableListOf() }.add(e)
            }
            return map.entries.map { (domain, entries) ->
                val latest = entries.maxByOrNull { it.lastSeenMs } ?: entries.first()
                UniqueDomainRow(
                    domain = domain,
                    count = entries.size,
                    allowed = latest.allowed,
                    lastSeenMs = latest.lastSeenMs,
                    reason = latest.reason
                )
            }.sortedByDescending { it.lastSeenMs }
        }
    }

    fun evaluateDomain(rawDomain: String): EvaluationResult {
        val domain = normalizeDomain(rawDomain)
        val now = System.currentTimeMillis()
        synchronized(lock) {
            if (settings.lockdownMode) {
                return EvaluationResult(false, "Geçici tam kilit etkin")
            }
            val matched = whitelist.firstOrNull { rule ->
                if (!rule.enabled) return@firstOrNull false
                if (rule.expiresAtMs != null && rule.expiresAtMs <= now) return@firstOrNull false
                domain == rule.domain || (rule.includeSubdomains && domain.endsWith(".${rule.domain}"))
            }
            return if (matched != null) {
                val pattern = if (matched.includeSubdomains) "*.${matched.domain}" else matched.domain
                EvaluationResult(true, "Beyaz liste: $pattern")
            } else {
                EvaluationResult(false, "Varsayılan engelleme")
            }
        }
    }

    fun recordTraffic(rawDomain: String, allowed: Boolean, reason: String) {
        val domain = normalizeDomain(rawDomain)
        if (domain.isEmpty()) return
        val now = System.currentTimeMillis()
        synchronized(lock) {
            logs.add(
                0,
                TrafficLogEntry(
                    id = UUID.randomUUID().toString(),
                    domain = domain,
                    allowed = allowed,
                    reason = reason,
                    firstSeenMs = now,
                    lastSeenMs = now
                )
            )
            // FIFO: evict earliest-inserted entries when exceeding 10,000 rows
            if (logs.size > MAX_LOG_ROWS) {
                val excess = logs.size - MAX_LOG_ROWS
                val toDrop = logs.indices
                    .sortedWith(compareBy<Int> { logs[it].firstSeenMs }.thenByDescending { it })
                    .take(excess)
                    .toSet()
                logs = logs.filterIndexed { idx, _ -> idx !in toDrop }.toMutableList()
            }
            saveLogs()
        }
        notifyListeners()
    }

    fun clearLogs() {
        synchronized(lock) {
            logs.clear()
            saveLogs()
        }
        notifyListeners()
    }

    fun addOrUpdateWhitelist(
        rawDomain: String,
        includeSubdomains: Boolean,
        durationMinutes: Long?,
        note: String
    ) {
        val domain = normalizeDomain(rawDomain)
        if (domain.isEmpty()) return
        val now = System.currentTimeMillis()
        val expiresAt = durationMinutes?.let { now + it * 60_000L }
        val durationLabel = when {
            durationMinutes == null -> "kalıcı"
            durationMinutes >= 1440 -> "${durationMinutes / 1440} gün"
            durationMinutes >= 60 -> "${durationMinutes / 60} saat"
            else -> "$durationMinutes dk"
        }

        synchronized(lock) {
            val idx = whitelist.indexOfFirst { it.domain == domain }
            if (idx >= 0) {
                val existing = whitelist[idx]
                whitelist[idx] = existing.copy(
                    includeSubdomains = includeSubdomains,
                    enabled = true,
                    note = note.ifBlank { existing.note },
                    expiresAtMs = expiresAt
                )
            } else {
                whitelist.add(
                    0,
                    WhitelistRule(
                        id = UUID.randomUUID().toString(),
                        domain = domain,
                        includeSubdomains = includeSubdomains,
                        enabled = true,
                        note = note,
                        addedAtMs = now,
                        expiresAtMs = expiresAt
                    )
                )
            }
            val scopeLabel = if (includeSubdomains) "alt alanlar dahil" else "tam eşleşme"
            val notePart = if (note.isNotBlank()) " · Not: $note" else ""
            addAuditLocked(
                "Beyaz listeye eklendi",
                if (includeSubdomains) "*.$domain" else domain,
                "$scopeLabel · $durationLabel$notePart"
            )
            saveWhitelist()
        }
        notifyListeners()
    }

    fun toggleWhitelistRule(id: String) {
        synchronized(lock) {
            val idx = whitelist.indexOfFirst { it.id == id }
            if (idx < 0) return
            val next = whitelist[idx].copy(enabled = !whitelist[idx].enabled)
            whitelist[idx] = next
            addAuditLocked(
                "Kural durumu değişti",
                next.domain,
                if (next.enabled) "Etkinleştirildi" else "Duraklatıldı"
            )
            saveWhitelist()
        }
        notifyListeners()
    }

    fun toggleRuleSubdomains(id: String) {
        synchronized(lock) {
            val idx = whitelist.indexOfFirst { it.id == id }
            if (idx < 0) return
            val next = whitelist[idx].copy(includeSubdomains = !whitelist[idx].includeSubdomains)
            whitelist[idx] = next
            saveWhitelist()
        }
        notifyListeners()
    }

    fun removeWhitelistRule(id: String) {
        synchronized(lock) {
            val target = whitelist.firstOrNull { it.id == id } ?: return
            whitelist.removeAll { it.id == id }
            addAuditLocked("Beyaz listeden çıkarıldı", target.domain, "Yeniden engellenecek")
            saveWhitelist()
        }
        notifyListeners()
    }

    fun clearWhitelist() {
        synchronized(lock) {
            whitelist.clear()
            addAuditLocked("Beyaz liste temizlendi", "Tüm liste", "Tüm trafik yeniden engelleniyor")
            saveWhitelist()
        }
        notifyListeners()
    }

    fun expireTimedRules(): Int {
        val now = System.currentTimeMillis()
        var expiredCount = 0
        synchronized(lock) {
            val expired = whitelist.filter { it.expiresAtMs != null && it.expiresAtMs <= now }
            if (expired.isEmpty()) return 0
            val expiredIds = expired.map { it.id }.toSet()
            expiredCount = expired.size
            whitelist.removeAll { it.id in expiredIds }
            expired.forEach { r ->
                addAuditLocked("Süreli izin doldu", r.domain, "Otomatik olarak yeniden engellendi")
            }
            saveWhitelist()
        }
        notifyListeners()
        return expiredCount
    }

    fun toggleBypassPackage(packageName: String, label: String): Boolean {
        val added: Boolean
        synchronized(lock) {
            if (bypassedPackages.contains(packageName)) {
                bypassedPackages.remove(packageName)
                added = false
                addAuditLocked("Uygulama VPN kapsamına alındı", label, packageName)
            } else {
                bypassedPackages.add(packageName)
                added = true
                addAuditLocked("Uygulama VPN dışına alındı", label, packageName)
            }
            saveBypassed()
        }
        notifyListeners()
        return added
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings, auditAction: String? = null, auditDetail: String? = null) {
        synchronized(lock) {
            settings = transform(settings)
            saveSettings()
            if (auditAction != null && auditDetail != null) {
                addAuditLocked(auditAction, "Kalkan VPN", auditDetail)
            }
        }
        notifyListeners()
    }

    fun clearAuditLog() {
        synchronized(lock) {
            auditLog.clear()
            saveAudit()
        }
        notifyListeners()
    }

    fun exportBackupJson(): String {
        synchronized(lock) {
            val root = JSONObject()
            root.put("app", "Kalkan VPN")
            root.put("version", 1)
            root.put("exportedAtMs", System.currentTimeMillis())

            val sObj = JSONObject().apply {
                put("lockdownMode", settings.lockdownMode)
                put("blockIpv6Dns", settings.blockIpv6Dns)
                put("defaultSubdomains", settings.defaultSubdomains)
                put("upstreamDns", settings.upstreamDns)
                put("themeMode", settings.themeMode)
            }
            root.put("settings", sObj)

            val wArr = JSONArray()
            whitelist.forEach { r ->
                wArr.put(
                    JSONObject().apply {
                        put("id", r.id)
                        put("domain", r.domain)
                        put("includeSubdomains", r.includeSubdomains)
                        put("enabled", r.enabled)
                        put("note", r.note)
                        put("addedAtMs", r.addedAtMs)
                        if (r.expiresAtMs != null) put("expiresAtMs", r.expiresAtMs) else put("expiresAtMs", JSONObject.NULL)
                    }
                )
            }
            root.put("whitelist", wArr)

            val bArr = JSONArray()
            bypassedPackages.forEach { bArr.put(it) }
            root.put("bypassedPackages", bArr)

            val aArr = JSONArray()
            auditLog.forEach { e ->
                aArr.put(
                    JSONObject().apply {
                        put("id", e.id)
                        put("timestampMs", e.timestampMs)
                        put("action", e.action)
                        put("target", e.target)
                        put("detail", e.detail)
                    }
                )
            }
            root.put("auditLog", aArr)

            return root.toString(2)
        }
    }

    fun importBackupJson(json: String): String {
        val root = JSONObject(json)
        val wArr = root.optJSONArray("whitelist") ?: throw IllegalArgumentException("Geçersiz yedek dosyası")
        synchronized(lock) {
            val nextWhitelist = mutableListOf<WhitelistRule>()
            for (i in 0 until wArr.length()) {
                val o = wArr.getJSONObject(i)
                val dom = normalizeDomain(o.optString("domain", ""))
                if (dom.isNotEmpty()) {
                    nextWhitelist.add(
                        WhitelistRule(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            domain = dom,
                            includeSubdomains = o.optBoolean("includeSubdomains", false),
                            enabled = o.optBoolean("enabled", true),
                            note = o.optString("note", ""),
                            addedAtMs = o.optLong("addedAtMs", System.currentTimeMillis()),
                            expiresAtMs = if (o.isNull("expiresAtMs")) null else o.optLong("expiresAtMs")
                        )
                    )
                }
            }
            whitelist = nextWhitelist
            saveWhitelist()

            root.optJSONArray("bypassedPackages")?.let { bArr ->
                val nextBypass = mutableSetOf<String>()
                for (i in 0 until bArr.length()) {
                    val pkg = bArr.optString(i, "")
                    if (pkg.isNotBlank()) nextBypass.add(pkg)
                }
                bypassedPackages = nextBypass
                saveBypassed()
            }

            root.optJSONObject("settings")?.let { sObj ->
                settings = AppSettings(
                    lockdownMode = sObj.optBoolean("lockdownMode", settings.lockdownMode),
                    blockIpv6Dns = sObj.optBoolean("blockIpv6Dns", settings.blockIpv6Dns),
                    defaultSubdomains = sObj.optBoolean("defaultSubdomains", settings.defaultSubdomains),
                    upstreamDns = sObj.optString("upstreamDns", settings.upstreamDns).ifBlank { "1.1.1.1" },
                    themeMode = sObj.optString("themeMode", settings.themeMode)
                )
                saveSettings()
            }

            addAuditLocked("Yedek geri yüklendi", "JSON Yedek", "${whitelist.size} kural, ${bypassedPackages.size} uygulama istisnası")
            notifyListeners()
            return "${whitelist.size} beyaz liste kuralı ve ${bypassedPackages.size} uygulama istisnası geri yüklendi."
        }
    }
}
