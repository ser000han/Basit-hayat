package com.kalkanvpn.app

import android.graphics.drawable.Drawable

data class WhitelistRule(
    val id: String,
    val domain: String,
    val includeSubdomains: Boolean,
    val enabled: Boolean,
    val note: String,
    val addedAtMs: Long,
    val expiresAtMs: Long? = null
)

data class TrafficLogEntry(
    val id: String,
    val domain: String,
    val allowed: Boolean,
    val reason: String,
    val firstSeenMs: Long,
    val lastSeenMs: Long
)

data class UniqueDomainRow(
    val domain: String,
    val count: Int,
    val allowed: Boolean,
    val lastSeenMs: Long,
    val reason: String
)

data class AuditLogEntry(
    val id: String,
    val timestampMs: Long,
    val action: String,
    val target: String,
    val detail: String
)

data class AppSettings(
    val lockdownMode: Boolean = false,
    val blockIpv6Dns: Boolean = true,
    val defaultSubdomains: Boolean = false,
    val upstreamDns: String = "1.1.1.1",
    val themeMode: String = "dark"
)

data class EvaluationResult(
    val allowed: Boolean,
    val reason: String
)

data class InstalledAppItem(
    val packageName: String,
    val label: String,
    val icon: Drawable?,
    val isSystem: Boolean,
    val bypassed: Boolean
)
