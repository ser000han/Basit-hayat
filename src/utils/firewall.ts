import type {
  FirewallSettings,
  SecurityAppException,
  TrafficAction,
  TrafficCategory,
  TrafficLogEntry,
  TrafficProtocol,
  WhitelistRule,
} from '../types';

export const MAX_TRAFFIC_LOG_ROWS = 10_000;

export function normalizeDomain(raw: string): string {
  let value = raw.trim().toLowerCase();
  value = value.replace(/^https?:\/\//i, '');
  value = value.replace(/^wss?:\/\//i, '');
  value = value.split('/')[0] ?? '';
  value = value.split('?')[0] ?? '';
  value = value.split('#')[0] ?? '';
  value = value.replace(/:\d+$/, '');
  value = value.replace(/^\.+|\.+$/g, '');
  if (value.startsWith('*.')) {
    value = value.slice(2);
  }
  return value.trim();
}

export function isValidDomainOrIp(raw: string): { valid: boolean; normalized: string; error?: string; isWildcard: boolean } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Lütfen bir alan adı girin.', isWildcard: false };
  }

  const isWildcard = trimmed.startsWith('*.') || trimmed.includes('/*.');
  const normalized = normalizeDomain(trimmed);

  if (!normalized) {
    return { valid: false, normalized: '', error: 'Geçersiz alan adı biçimi.', isWildcard };
  }

  if (/\s/.test(normalized)) {
    return { valid: false, normalized, error: 'Alan adı boşluk içeremez.', isWildcard };
  }

  const ipv4Regex = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  if (ipv4Regex.test(normalized)) {
    return { valid: true, normalized, isWildcard: false };
  }

  if (normalized === 'localhost') {
    return { valid: true, normalized, isWildcard: false };
  }

  const domainRegex = /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
  if (!domainRegex.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Geçerli bir alan adı girin (ör. ornek.com veya *.ornek.com).',
      isWildcard,
    };
  }

  return { valid: true, normalized, isWildcard };
}

export function isIpAddress(value: string): boolean {
  const ipv4Regex = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  const ipv6Regex = /^[0-9a-f:]+$/i;
  return ipv4Regex.test(value) || (value.includes(':') && ipv6Regex.test(value));
}

export function matchesWhitelistRule(domain: string, rule: WhitelistRule, nowMs: number = Date.now()): boolean {
  if (!rule.enabled) return false;
  if (rule.expiresAt) {
    const expMs = Date.parse(rule.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) return false;
  }
  const target = normalizeDomain(domain);
  const pattern = normalizeDomain(rule.domain);
  if (!target || !pattern) return false;
  if (target === pattern) return true;
  if (rule.includeSubdomains && target.endsWith(`.${pattern}`)) return true;
  return false;
}

export function matchesAppException(
  domain: string,
  processName: string | undefined,
  appExceptions: SecurityAppException[] | undefined
): SecurityAppException | null {
  if (!appExceptions || appExceptions.length === 0) return null;
  const cleanDomain = normalizeDomain(domain);
  const proc = (processName ?? '').trim().toLowerCase();

  for (let i = 0; i < appExceptions.length; i++) {
    const app = appExceptions[i];
    if (!app.enabled) continue;
    const appName = app.name.toLowerCase();
    const appExe = app.executable.toLowerCase();
    if (proc && (proc === appName || proc === appExe || proc.includes(appName) || (appExe && proc.includes(appExe)))) {
      return app;
    }
    if (cleanDomain && app.domains.length > 0) {
      for (let j = 0; j < app.domains.length; j++) {
        const pattern = normalizeDomain(app.domains[j]);
        if (pattern && (cleanDomain === pattern || cleanDomain.endsWith(`.${pattern}`))) {
          return app;
        }
      }
    }
  }
  return null;
}

export function evaluateDomain(
  domain: string,
  vpnEnabled: boolean,
  whitelist: WhitelistRule[],
  settings: FirewallSettings,
  processName?: string,
  appExceptions?: SecurityAppException[]
): { action: TrafficAction; matchedRule?: string; bypassApp?: string; reason: string } {
  const clean = normalizeDomain(domain);

  if (!vpnEnabled) {
    return {
      action: 'allowed',
      reason: 'VPN koruması kapalı olduğu için trafik doğrudan geçirildi.',
    };
  }

  if (settings.lockdownMode) {
    return {
      action: 'blocked',
      reason: 'Geçici tam kilit etkin — tüm beyaz liste izinleri ve uygulama istisnaları durduruldu.',
    };
  }

  const matchedApp = matchesAppException(clean, processName, appExceptions);
  if (matchedApp) {
    return {
      action: 'allowed',
      bypassApp: matchedApp.name,
      matchedRule: matchedApp.executable || matchedApp.name,
      reason: `Uygulama istisnası: ${matchedApp.name} VPN dışında tutuldu.`,
    };
  }

  const matched = whitelist.find((rule) => matchesWhitelistRule(clean, rule));
  if (matched) {
    const expiryNote = matched.expiresAt ? ` (${formatRemainingTime(matched.expiresAt)})` : '';
    return {
      action: 'allowed',
      matchedRule: matched.includeSubdomains ? `*.${matched.domain}` : matched.domain,
      reason: `Beyaz liste kuralıyla eşleşti (${matched.includeSubdomains ? `*.${matched.domain}` : matched.domain})${expiryNote}.`,
    };
  }

  if (settings.blockDirectIp && isIpAddress(clean)) {
    return {
      action: 'blocked',
      reason: 'Doğrudan IP bağlantısı varsayılan olarak engellendi.',
    };
  }

  if (settings.strictBlockAll) {
    return {
      action: 'blocked',
      reason: 'Beyaz listede bulunmadığı için otomatik kara listeye alındı ve engellendi.',
    };
  }

  return {
    action: 'allowed',
    reason: 'Katı engelleme modu devre dışı olduğu için izin verildi.',
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '--:--:--';
  }
}

export function formatDateShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function formatRemainingTime(expiresAt: string, nowMs: number = Date.now()): string {
  const diffMs = Date.parse(expiresAt) - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Süresi doldu';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) return `${totalMinutes} dk kaldı`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) return mins > 0 ? `${hours} sa ${mins} dk kaldı` : `${hours} sa kaldı`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} gün ${remHours} sa kaldı` : `${days} gün kaldı`;
}

export function inferCategory(domain: string): TrafficCategory {
  const d = domain.toLowerCase();
  if (isIpAddress(d)) return 'Doğrudan IP';
  if (/analytics|telemetry|metrics|pixel|tracker|tagmanager|clarity|hotjar|mixpanel|sentry/.test(d)) return 'İzleyici';
  if (/doubleclick|googlesyndication|adservice|ads\.|taboola|outbrain|criteo|adnxs/.test(d)) return 'Reklam';
  if (/instagram|facebook|fbcdn|tiktok|twitter|x\.com|linkedin|reddit|snapchat|pinterest/.test(d)) return 'Sosyal Medya';
  if (/youtube|netflix|spotify|twitch|vimeo|soundcloud|exxen|blutv/.test(d)) return 'Akış / Medya';
  if (/github|gitlab|npmjs|docker|stackoverflow|vercel|cloudflare|amazonaws|azure/.test(d)) return 'Geliştirici';
  if (/mail|smtp|imap|outlook|gmail|proton/.test(d)) return 'E-Posta';
  if (/apple\.com|icloud|windows|microsoft|msft|ubuntu|ntp\.|push\./.test(d)) return 'Sistem';
  return 'Genel Web';
}

export function generatePacScript(whitelist: WhitelistRule[], vpnEnabled: boolean): string {
  const activeRules = whitelist.filter((r) => r.enabled);
  const conditionLines = activeRules.map((rule) => {
    const safeDomain = normalizeDomain(rule.domain).replace(/\\/g, '').replace(/"/g, '');
    if (rule.includeSubdomains) {
      return `  if (host === "${safeDomain}" || dnsDomainIs(host, ".${safeDomain}")) return "DIRECT";`;
    }
    return `  if (host === "${safeDomain}") return "DIRECT";`;
  });

  if (!vpnEnabled) {
    return `// Kalkan VPN — Proxy Otomatik Yapılandırma (PAC)
// Not: VPN şu anda kapalı görünüyor. Korumayı aktif etmek için uygulamadan VPN'i açın.
function FindProxyForURL(url, host) {
  return "DIRECT";
}`;
  }

  return `// Kalkan VPN — Varsayılan Tüm Trafiği Engelle (Default-Deny) PAC Dosyası
// Aktif beyaz liste kural sayısı: ${activeRules.length}
// Kullanım: Sistem veya tarayıcı ağ ayarlarında "Otomatik Proxy Yapılandırma (PAC)" alanına bu dosyayı gösterin.
function FindProxyForURL(url, host) {
  host = host.toLowerCase();

  // Yerel ağ bağlantıları
  if (isPlainHostName(host) || host === "localhost" || host === "127.0.0.1") {
    return "DIRECT";
  }

  // Beyaz Liste (İzin Verilen Alan Adları)
${conditionLines.length > 0 ? conditionLines.join('\n') : '  // Henüz aktif beyaz liste kuralı yok — tüm internet trafiği engellenecek.'}

  // Varsayılan: Diğer tüm trafiği geçersiz yerel porta yönlendirerek engelle
  return "PROXY 127.0.0.1:0";
}`;
}

export function generateKalkanFilterRules(whitelist: WhitelistRule[], settings: FirewallSettings): string {
  const activeRules = whitelist.filter((r) => r.enabled);
  const lines = [
    '# Kalkan VPN — Bağımsız Filtre Kuralları',
    '# Politika: Varsayılan olarak tüm trafiği engelle, yalnızca beyaz listeye izin ver',
    `# Aktif beyaz liste kuralı: ${activeRules.length}`,
    '',
    '# Varsayılan engelleme',
    'ENGELLE *',
    settings.blockDirectIp ? 'ENGELLE_IP_DOGRUDAN ETKIN' : 'ENGELLE_IP_DOGRUDAN KAPALI',
    '',
    '# Beyaz Liste İzinleri',
  ];

  if (activeRules.length === 0) {
    lines.push('# (Henüz beyaz liste kuralı eklenmedi)');
  } else {
    activeRules.forEach((rule) => {
      const domain = normalizeDomain(rule.domain);
      const comment = rule.note ? ` # ${rule.note}` : '';
      if (rule.includeSubdomains) {
        lines.push(`IZIN *.${domain}${comment}`);
      } else {
        lines.push(`IZIN ${domain}${comment}`);
      }
    });
  }

  return lines.join('\n');
}

export function generateNftablesConfig(whitelist: WhitelistRule[], settings: FirewallSettings): string {
  const activeRules = whitelist.filter((r) => r.enabled);
  const lines = [
    '#!/usr/sbin/nft -f',
    '# Kalkan VPN — Linux Güvenlik Duvarı & Beyaz Liste Şablonu',
    '# Uyarı: Alan adlarını uygulamadan önce IP bloklarına çözümleyerek izin kümesine ekleyin.',
    '',
    'flush ruleset',
    '',
    'table inet kalkan_firewall {',
    '  set allowed_v4 {',
    '    type ipv4_addr',
    '    flags interval',
    '    # Beyaz listedeki alan adlarının IP adresleri buraya eklenir',
    '  }',
    '',
    '  chain output {',
    '    type filter hook output priority 0; policy drop;',
    '    oif "lo" accept',
    '    ct state established,related accept',
    settings.dnsKillSwitch ? '    udp dport 53 ip daddr 127.0.0.1 accept' : '    udp dport 53 accept',
    '    ip daddr @allowed_v4 accept',
    settings.blockIpv6Leak ? '    meta nfproto ipv6 counter drop' : '    # IPv6 sızıntı engellemesi devre dışı',
    '    counter drop comment "Kalkan: Tum diger trafik engellendi"',
    '  }',
    '}',
    '',
    '# İzin Verilen Alan Adları:',
  ];

  activeRules.forEach((r) => {
    const domain = normalizeDomain(r.domain);
    lines.push(`# ${r.includeSubdomains ? '*.' : ''}${domain}`);
  });

  if (activeRules.length === 0) {
    lines.push('# (Henüz beyaz liste kuralı eklenmedi)');
  }

  return lines.join('\n');
}

export function generateTunnelConfig(whitelist: WhitelistRule[], settings: FirewallSettings): string {
  const activeRules = whitelist.filter((r) => r.enabled);
  const lines = [
    '# Kalkan VPN — Bağımsız Tünel ve Kill-Switch Yapılandırması',
    '# Politika: Tünel dışındaki tüm giden bağlantıları reddet',
    '',
    '[TUNEL]',
    'ARAYUZ = kalkan0',
    'ADRES = 10.8.0.2/32',
    'DNS = 127.0.0.1',
    `KATI_ENGELLEME = ${settings.strictBlockAll ? 'ETKIN' : 'KAPALI'}`,
    `DOGRUDAN_IP_ENGELLE = ${settings.blockDirectIp ? 'ETKIN' : 'KAPALI'}`,
    `IPV6_SIZINTI_ENGELLE = ${settings.blockIpv6Leak ? 'ETKIN' : 'KAPALI'}`,
    `DNS_KILL_SWITCH = ${settings.dnsKillSwitch ? 'ETKIN' : 'KAPALI'}`,
    '',
    '[KILL_SWITCH]',
    'BASLANGIC = iptables -I OUTPUT ! -o kalkan0 -m addrtype ! --dst-type LOCAL -j REJECT',
    'KAPATMA = iptables -D OUTPUT ! -o kalkan0 -m addrtype ! --dst-type LOCAL -j REJECT',
    '',
    '# İzin Verilen Alan Adları (Beyaz Liste):',
  ];

  if (activeRules.length === 0) {
    lines.push('# (Henüz beyaz liste kuralı eklenmedi)');
  } else {
    activeRules.forEach((r) => {
      const domain = normalizeDomain(r.domain);
      lines.push(`# ${r.includeSubdomains ? '*.' : ''}${domain}${r.note ? ` — ${r.note}` : ''}`);
    });
  }

  return lines.join('\n');
}

export interface SampleTrafficBlueprint {
  domain: string;
  ip: string;
  protocol: TrafficProtocol;
  port: number;
  category: TrafficCategory;
  processName: string;
  avgBytes: number;
}

export const SAMPLE_TRAFFIC_CATALOG: SampleTrafficBlueprint[] = [
  { domain: 'www.google.com', ip: '142.250.187.196', protocol: 'HTTPS', port: 443, category: 'Genel Web', processName: 'Tarayıcı', avgBytes: 26400 },
  { domain: 'telemetry.microsoft.com', ip: '20.190.159.10', protocol: 'HTTPS', port: 443, category: 'İzleyici', processName: 'Sistem Hizmeti', avgBytes: 14200 },
  { domain: 'pagead2.googlesyndication.com', ip: '142.250.187.2', protocol: 'HTTPS', port: 443, category: 'Reklam', processName: 'Tarayıcı', avgBytes: 38400 },
  { domain: 'graph.instagram.com', ip: '157.240.221.63', protocol: 'QUIC', port: 443, category: 'Sosyal Medya', processName: 'Tarayıcı', avgBytes: 22100 },
  { domain: 'analytics.tiktok.com', ip: '23.48.201.94', protocol: 'HTTPS', port: 443, category: 'İzleyici', processName: 'Tarayıcı', avgBytes: 9850 },
  { domain: 'events.data.msn.com', ip: '40.126.32.140', protocol: 'HTTPS', port: 443, category: 'İzleyici', processName: 'Arka Plan', avgBytes: 6400 },
  { domain: 'doubleclick.net', ip: '172.217.169.174', protocol: 'DNS', port: 53, category: 'Reklam', processName: 'Sistem DNS', avgBytes: 512 },
  { domain: 'api.x.com', ip: '104.244.42.65', protocol: 'HTTPS', port: 443, category: 'Sosyal Medya', processName: 'Tarayıcı', avgBytes: 18900 },
  { domain: 'metrics.icloud.com', ip: '17.248.210.41', protocol: 'HTTPS', port: 443, category: 'Sistem', processName: 'Senkronizasyon', avgBytes: 8740 },
  { domain: 's.youtube.com', ip: '142.250.185.174', protocol: 'QUIC', port: 443, category: 'Akış / Medya', processName: 'Tarayıcı', avgBytes: 64200 },
  { domain: 'cdn.taboola.com', ip: '151.101.66.132', protocol: 'HTTPS', port: 443, category: 'Reklam', processName: 'Tarayıcı', avgBytes: 29300 },
  { domain: 'api.github.com', ip: '140.82.121.6', protocol: 'HTTPS', port: 443, category: 'Geliştirici', processName: 'Terminal / IDE', avgBytes: 11200 },
  { domain: 'imap.gmail.com', ip: '142.251.141.108', protocol: 'TCP', port: 993, category: 'E-Posta', processName: 'E-Posta İstemcisi', avgBytes: 4200 },
  { domain: 'static.hotjar.com', ip: '13.225.103.52', protocol: 'HTTPS', port: 443, category: 'İzleyici', processName: 'Tarayıcı', avgBytes: 15600 },
  { domain: 'update.googleapis.com', ip: '142.250.186.99', protocol: 'HTTPS', port: 443, category: 'Sistem', processName: 'Güncelleyici', avgBytes: 51200 },
  { domain: 'www.e-devlet.gov.tr', ip: '212.156.110.20', protocol: 'HTTPS', port: 443, category: 'Genel Web', processName: 'Tarayıcı', avgBytes: 24800 },
  { domain: '185.199.108.153', ip: '185.199.108.153', protocol: 'TCP', port: 443, category: 'Doğrudan IP', processName: 'Bilinmeyen Süreç', avgBytes: 3100 },
  { domain: 'pixel.facebook.com', ip: '157.240.221.35', protocol: 'HTTPS', port: 443, category: 'Reklam', processName: 'Tarayıcı', avgBytes: 4820 },
  { domain: 'api.spotify.com', ip: '35.186.224.25', protocol: 'WS', port: 443, category: 'Akış / Medya', processName: 'Müzik Uygulaması', avgBytes: 19400 },
  { domain: 'browser.sentry-cdn.com', ip: '151.101.2.49', protocol: 'HTTPS', port: 443, category: 'İzleyici', processName: 'Tarayıcı', avgBytes: 11800 },
  { domain: 'connectivitycheck.gstatic.com', ip: '142.250.187.195', protocol: 'DNS', port: 53, category: 'Sistem', processName: 'Ağ Denetimi', avgBytes: 420 },
  { domain: 'api.openai.com', ip: '104.18.32.47', protocol: 'HTTPS', port: 443, category: 'Genel Web', processName: 'Tarayıcı', avgBytes: 16500 },
  { domain: 'c.amazon-adsystem.com', ip: '52.94.236.248', protocol: 'HTTPS', port: 443, category: 'Reklam', processName: 'Tarayıcı', avgBytes: 8900 },
  { domain: 'turkiye.gov.tr', ip: '212.156.110.22', protocol: 'HTTPS', port: 443, category: 'Genel Web', processName: 'Tarayıcı', avgBytes: 31200 },
  { domain: 'registry.npmjs.org', ip: '104.16.25.34', protocol: 'HTTPS', port: 443, category: 'Geliştirici', processName: 'Node.js', avgBytes: 44100 },
];

export function reevaluateLogs(
  logs: TrafficLogEntry[],
  vpnEnabled: boolean,
  whitelist: WhitelistRule[],
  settings: FirewallSettings,
  appExceptions?: SecurityAppException[]
): TrafficLogEntry[] {
  return logs.map((entry) => {
    const result = evaluateDomain(
      entry.domain,
      vpnEnabled,
      whitelist,
      settings,
      entry.processName,
      appExceptions
    );
    return {
      ...entry,
      lastDecision: result.action,
      matchedRule: result.matchedRule,
      bypassApp: result.bypassApp,
    };
  });
}

export function createLogFromBlueprint(
  bp: SampleTrafficBlueprint,
  vpnEnabled: boolean,
  whitelist: WhitelistRule[],
  settings: FirewallSettings,
  appExceptions?: SecurityAppException[]
): TrafficLogEntry {
  const now = new Date().toISOString();
  const evaluation = evaluateDomain(
    bp.domain,
    vpnEnabled,
    whitelist,
    settings,
    bp.processName,
    appExceptions
  );
  const jitter = Math.round(bp.avgBytes * (0.6 + Math.random() * 0.9));
  return {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    domain: bp.domain,
    ip: bp.ip,
    protocol: bp.protocol,
    port: bp.port,
    category: bp.category,
    processName: bp.processName,
    requestCount: 1,
    bytesAttempted: jitter,
    firstSeen: now,
    lastSeen: now,
    lastDecision: evaluation.action,
    matchedRule: evaluation.matchedRule,
    bypassApp: evaluation.bypassApp,
  };
}

export function generateSplitTunnelCommands(appExceptions: SecurityAppException[]): string {
  const active = appExceptions.filter((a) => a.enabled);
  const lines = [
    '# Kalkan VPN — Bağımsız Uygulama İstisna Kuralları',
    `# Etkin istisna sayısı: ${active.length}`,
    '',
  ];

  if (active.length === 0) {
    lines.push('# Henüz VPN dışında tutulan uygulama seçilmedi.');
    lines.push('# "Uygulama İstisnaları" ekranından istediğiniz herhangi bir uygulamayı ekleyebilirsiniz.');
    return lines.join('\n');
  }

  lines.push('# --- Süreç Tabanlı İstisna Listesi ---');
  active.forEach((app) => {
    const safeName = app.name.replace(/"/g, '');
    const safeExe = app.executable.replace(/"/g, '');
    lines.push(`ISTISNA_UYGULAMA "${safeName}" SUREC="${safeExe}" KATEGORI="${app.category}"`);
  });

  const withDomains = active.filter((a) => a.domains.length > 0);
  if (withDomains.length > 0) {
    lines.push('');
    lines.push('# --- Alan Adı İstisna Satırları ---');
    withDomains.forEach((app) => {
      app.domains.forEach((dom) => {
        lines.push(`IZIN *.${normalizeDomain(dom)} # ${app.name}`);
      });
    });
  }

  lines.push('');
  lines.push('# --- Sistem Yönlendirme Notu ---');
  active.forEach((app) => {
    lines.push(`# ${app.name} (${app.executable}) -> doğrudan bağlantı arayüzüne yönlendirin`);
  });

  return lines.join('\n');
}

export function enforceFifoLimit(
  entries: TrafficLogEntry[],
  limit: number = MAX_TRAFFIC_LOG_ROWS
): { entries: TrafficLogEntry[]; evicted: number } {
  if (entries.length <= limit) {
    return { entries, evicted: 0 };
  }
  const excess = entries.length - limit;
  const indexed = entries.map((entry, idx) => ({
    idx,
    time: Date.parse(entry.firstSeen) || 0,
  }));
  indexed.sort((a, b) => a.time - b.time || b.idx - a.idx);
  const toDrop = new Set<number>();
  for (let i = 0; i < excess; i++) {
    toDrop.add(indexed[i].idx);
  }
  const kept = entries.filter((_, idx) => !toDrop.has(idx));
  return { entries: kept, evicted: excess };
}

export function mergeDuplicateDomains(
  entries: TrafficLogEntry[]
): { entries: TrafficLogEntry[]; mergedCount: number } {
  const map = new Map<string, TrafficLogEntry>();
  let mergedCount = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const key = normalizeDomain(entry.domain);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...entry });
      continue;
    }

    mergedCount++;
    const existingLastMs = Date.parse(existing.lastSeen) || 0;
    const entryLastMs = Date.parse(entry.lastSeen) || 0;
    const existingFirstMs = Date.parse(existing.firstSeen) || 0;
    const entryFirstMs = Date.parse(entry.firstSeen) || 0;

    const latest = entryLastMs >= existingLastMs ? entry : existing;
    const earliestFirstSeen =
      entryFirstMs > 0 && (existingFirstMs === 0 || entryFirstMs < existingFirstMs)
        ? entry.firstSeen
        : existing.firstSeen;

    map.set(key, {
      ...latest,
      domain: latest.domain,
      requestCount: existing.requestCount + entry.requestCount,
      bytesAttempted: existing.bytesAttempted + entry.bytesAttempted,
      firstSeen: earliestFirstSeen,
      lastSeen: latest.lastSeen,
    });
  }

  const merged = Array.from(map.values()).sort(
    (a, b) => (Date.parse(b.lastSeen) || 0) - (Date.parse(a.lastSeen) || 0)
  );
  return { entries: merged, mergedCount };
}

export function generateFifoTestBatch(
  count: number,
  startSeq: number,
  vpnEnabled: boolean,
  whitelist: WhitelistRule[],
  settings: FirewallSettings
): TrafficLogEntry[] {
  const bases = ['cdn.ornek.net', 'izleyici.site.com', 'api.hizmet.org', 'medya.akis.tv', 'reklam.ag.com', 'veri.bulut.io'];
  const protocols: TrafficProtocol[] = ['HTTPS', 'DNS', 'TCP', 'QUIC'];
  const processes = ['Tarayıcı', 'Sistem Hizmeti', 'Arka Plan', 'İstemci'];
  const baseMs = Date.now();
  const batch: TrafficLogEntry[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const seq = startSeq + i;
    const base = bases[seq % bases.length];
    const domain = `kayit-${seq}.${base}`;
    const ts = new Date(baseMs + i).toISOString();
    const evaluation = evaluateDomain(domain, vpnEnabled, whitelist, settings);
    const protocol = protocols[seq % protocols.length];
    batch[count - 1 - i] = {
      id: `fifo_${seq}_${baseMs}`,
      domain,
      ip: createSyntheticIp(domain),
      protocol,
      port: protocol === 'DNS' ? 53 : 443,
      category: inferCategory(domain),
      processName: processes[seq % processes.length],
      requestCount: 1,
      bytesAttempted: 1200 + (seq % 15) * 850,
      firstSeen: ts,
      lastSeen: ts,
      lastDecision: evaluation.action,
      matchedRule: evaluation.matchedRule,
    };
  }
  return batch;
}

export function createSyntheticIp(domain: string): string {
  if (isIpAddress(domain)) return domain;
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
  }
  const a = 20 + (hash % 180);
  const b = (hash >>> 8) % 250;
  const c = (hash >>> 16) % 250;
  const d = 1 + ((hash >>> 24) % 250);
  return `${a}.${b}.${c}.${d}`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
