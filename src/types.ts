export type ThemeMode = 'dark' | 'light' | 'system';

export type NavView = 'overview' | 'blacklist' | 'unique' | 'whitelist' | 'apps' | 'history' | 'export' | 'settings';

export type TrafficProtocol = 'HTTPS' | 'DNS' | 'TCP' | 'QUIC' | 'WS';

export type TrafficCategory =
  | 'İzleyici'
  | 'Sosyal Medya'
  | 'Reklam'
  | 'Genel Web'
  | 'Sistem'
  | 'Akış / Medya'
  | 'E-Posta'
  | 'Geliştirici'
  | 'Doğrudan IP';

export type TrafficAction = 'blocked' | 'allowed';

export interface WhitelistRule {
  id: string;
  domain: string;
  includeSubdomains: boolean;
  enabled: boolean;
  note: string;
  addedAt: string;
  expiresAt?: string | null;
  source: 'manual' | 'blacklist_move' | 'import';
}

export interface TrafficLogEntry {
  id: string;
  domain: string;
  ip: string;
  protocol: TrafficProtocol;
  port: number;
  category: TrafficCategory;
  processName: string;
  requestCount: number;
  bytesAttempted: number;
  firstSeen: string;
  lastSeen: string;
  lastDecision: TrafficAction;
  matchedRule?: string;
  bypassApp?: string;
}

export interface SecurityAppException {
  id: string;
  name: string;
  executable: string;
  category:
    | 'Antivirüs'
    | 'Güvenlik Duvarı'
    | 'Sistem Güvenliği'
    | 'Tarayıcı'
    | 'Geliştirici'
    | 'İletişim'
    | 'Medya / Oyun'
    | 'Bankacılık / İş'
    | 'Özel';
  domains: string[];
  note: string;
  enabled: boolean;
  isCustom?: boolean;
}

export interface FirewallSettings {
  strictBlockAll: boolean;
  lockdownMode: boolean;
  blockDirectIp: boolean;
  blockIpv6Leak: boolean;
  dnsKillSwitch: boolean;
  autoSubdomainOnMove: boolean;
  liveStreamEnabled: boolean;
  liveStreamIntervalMs: number;
}

export type AuditActionType =
  | 'whitelist_add'
  | 'whitelist_remove'
  | 'whitelist_expire'
  | 'whitelist_toggle'
  | 'whitelist_clear'
  | 'app_bypass_on'
  | 'app_bypass_off'
  | 'app_delete'
  | 'lockdown_on'
  | 'lockdown_off'
  | 'vpn_on'
  | 'vpn_off'
  | 'backup_import';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditActionType;
  target: string;
  detail: string;
}

export interface ExportFormatOption {
  id: 'pac' | 'kalkan_rules' | 'nftables' | 'tunnel' | 'split_tunnel';
  title: string;
  filename: string;
  description: string;
}
