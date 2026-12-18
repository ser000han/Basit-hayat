import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileCode2,
  History,
  Layers,
  ListChecks,
  Lock,
  LockOpen,
  Menu,
  Moon,
  Power,
  Settings,
  Shield,
  ShieldBan,
  ShieldPlus,
  Sun,
  X,
} from 'lucide-react';
import { AppExceptionsView } from './components/AppExceptionsView';
import { AuditLogView } from './components/AuditLogView';
import { BlacklistView } from './components/BlacklistView';
import { ConfirmWhitelistModal, type WhitelistConfirmOptions } from './components/ConfirmWhitelistModal';
import { ExportView } from './components/ExportView';
import { OverviewView } from './components/OverviewView';
import { SettingsView } from './components/SettingsView';
import { UniqueDomainsView } from './components/UniqueDomainsView';
import { WhitelistView } from './components/WhitelistView';
import {
  DEFAULT_SECURITY_APPS,
  DEFAULT_SETTINGS,
  INITIAL_LOGS,
  INITIAL_WHITELIST,
} from './data/initialData';
import type {
  AuditActionType,
  AuditLogEntry,
  FirewallSettings,
  NavView,
  SecurityAppException,
  ThemeMode,
  TrafficLogEntry,
  WhitelistRule,
} from './types';
import {
  createLogFromBlueprint,
  createSyntheticIp,
  enforceFifoLimit,
  evaluateDomain,
  generateFifoTestBatch,
  inferCategory,
  isValidDomainOrIp,
  matchesWhitelistRule,
  MAX_TRAFFIC_LOG_ROWS,
  mergeDuplicateDomains,
  normalizeDomain,
  reevaluateLogs,
  SAMPLE_TRAFFIC_CATALOG,
} from './utils/firewall';

const STORAGE_KEYS = {
  vpn: 'kalkan_vpn_enabled',
  whitelist: 'kalkan_vpn_whitelist_v2',
  logs: 'kalkan_vpn_logs_v4',
  apps: 'kalkan_vpn_app_exceptions_v2',
  audit: 'kalkan_vpn_audit_v1',
  settings: 'kalkan_vpn_settings',
  theme: 'kalkan_vpn_theme',
};

const MAX_AUDIT_ROWS = 500;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface ToastState {
  id: number;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: typeof Shield }> = [
  { id: 'overview', label: 'Genel Bakış', icon: Shield },
  { id: 'blacklist', label: 'Kara Liste', icon: ShieldBan },
  { id: 'unique', label: 'Farklı Alan Adları', icon: Layers },
  { id: 'whitelist', label: 'Beyaz Liste', icon: ListChecks },
  { id: 'apps', label: 'Uygulama İstisnaları', icon: ShieldPlus },
  { id: 'history', label: 'Karar Geçmişi', icon: History },
  { id: 'export', label: 'Kural Dışa Aktar', icon: FileCode2 },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export default function App() {
  const [view, setView] = useState<NavView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore storage errors
    }
    return 'dark';
  });

  const [vpnEnabled, setVpnEnabled] = useState<boolean>(() =>
    readJson<boolean>(STORAGE_KEYS.vpn, true)
  );
  const [settings, setSettings] = useState<FirewallSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readJson<Partial<FirewallSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [whitelist, setWhitelist] = useState<WhitelistRule[]>(() =>
    readJson<WhitelistRule[]>(STORAGE_KEYS.whitelist, INITIAL_WHITELIST)
  );
  const [appExceptions, setAppExceptions] = useState<SecurityAppException[]>(() =>
    readJson<SecurityAppException[]>(STORAGE_KEYS.apps, DEFAULT_SECURITY_APPS)
  );
  const [logs, setLogs] = useState<TrafficLogEntry[]>(() => {
    const stored = readJson<TrafficLogEntry[] | null>(STORAGE_KEYS.logs, null);
    return stored && Array.isArray(stored) ? stored : INITIAL_LOGS;
  });
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(() => {
    const stored = readJson<AuditLogEntry[] | null>(STORAGE_KEYS.audit, null);
    return stored && Array.isArray(stored) ? stored : [];
  });

  const appendAudit = useCallback((action: AuditActionType, target: string, detail: string) => {
    const entry: AuditLogEntry = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      target,
      detail,
    };
    setAuditLog((prev) => [entry, ...prev].slice(0, MAX_AUDIT_ROWS));
  }, []);

  const [pendingWhitelistDomain, setPendingWhitelistDomain] = useState<string | null>(null);
  const [evictedTotal, setEvictedTotal] = useState<number>(0);
  const fifoSeqRef = useRef<number>(1);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, undoLabel?: string, onUndo?: () => void) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, undoLabel, onUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      if (theme === 'dark') {
        root.classList.add('dark');
      } else if (theme === 'light') {
        root.classList.remove('dark');
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        root.classList.toggle('dark', prefersDark);
      }
    };
    apply();
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // ignore storage errors
    }
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.vpn, JSON.stringify(vpnEnabled));
    } catch {
      // ignore
    }
  }, [vpnEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.whitelist, JSON.stringify(whitelist));
    } catch {
      // ignore
    }
  }, [whitelist]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs));
    } catch {
      try {
        localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs.slice(0, 2500)));
      } catch {
        // storage quota unavailable
      }
    }
  }, [logs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.apps, JSON.stringify(appExceptions));
    } catch {
      // ignore
    }
  }, [appExceptions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.audit, JSON.stringify(auditLog));
    } catch {
      // ignore
    }
  }, [auditLog]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      setWhitelist((prevRules) => {
        const expired = prevRules.filter(
          (r) => r.expiresAt && Number.isFinite(Date.parse(r.expiresAt)) && Date.parse(r.expiresAt) <= nowMs
        );
        if (expired.length === 0) return prevRules;
        const remaining = prevRules.filter((r) => !expired.includes(r));
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, remaining, settings, appExceptions));
        expired.forEach((rule) => {
          appendAudit('whitelist_expire', rule.domain, 'Geçici izin süresi sona erdi ve yeniden engellendi.');
        });
        showToast(
          expired.length === 1
            ? `${expired[0].domain} geçici izni sona erdi ve yeniden engellendi.`
            : `${expired.length} geçici izin sona erdi ve yeniden engellendi.`
        );
        return remaining;
      });
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [vpnEnabled, settings, appExceptions, appendAudit, showToast]);

  const appendSampleEntry = useCallback(
    (count = 1) => {
      setLogs((prev) => {
        const added: TrafficLogEntry[] = [];
        for (let i = 0; i < count; i++) {
          const bp = SAMPLE_TRAFFIC_CATALOG[Math.floor(Math.random() * SAMPLE_TRAFFIC_CATALOG.length)];
          added.push(createLogFromBlueprint(bp, vpnEnabled, whitelist, settings, appExceptions));
        }
        const bounded = enforceFifoLimit([...added, ...prev], MAX_TRAFFIC_LOG_ROWS);
        if (bounded.evicted > 0) {
          setEvictedTotal((c) => c + bounded.evicted);
        }
        return bounded.entries;
      });
    },
    [vpnEnabled, whitelist, settings, appExceptions]
  );

  const handleMergeDuplicates = useCallback(() => {
    setLogs((prev) => {
      const result = mergeDuplicateDomains(prev);
      if (result.mergedCount > 0) {
        showToast(
          `${result.mergedCount.toLocaleString('tr-TR')} tekrarlanan satır birleştirildi (${result.entries.length.toLocaleString('tr-TR')} benzersiz alan adı kaldı).`
        );
      } else {
        showToast('Tekrarlanan alan adı bulunmuyor — tüm satırlar zaten benzersiz.');
      }
      return result.entries;
    });
  }, [showToast]);

  const handleAppendFifoTest = useCallback(
    (count: number) => {
      const startSeq = fifoSeqRef.current;
      fifoSeqRef.current += count;
      const batch = generateFifoTestBatch(count, startSeq, vpnEnabled, whitelist, settings);
      setLogs((prev) => {
        const combined = [...batch, ...prev];
        const bounded = enforceFifoLimit(combined, MAX_TRAFFIC_LOG_ROWS);
        if (bounded.evicted > 0) {
          setEvictedTotal((c) => c + bounded.evicted);
          showToast(
            `${count.toLocaleString('tr-TR')} kayıt eklendi · FIFO: ilk giren ${bounded.evicted.toLocaleString('tr-TR')} kayıt silindi.`
          );
        } else {
          showToast(`${count.toLocaleString('tr-TR')} kayıt kara listeye eklendi.`);
        }
        return bounded.entries;
      });
    },
    [vpnEnabled, whitelist, settings, showToast]
  );

  useEffect(() => {
    if (!settings.liveStreamEnabled) return;
    const timer = window.setInterval(() => {
      appendSampleEntry(1);
    }, settings.liveStreamIntervalMs);
    return () => window.clearInterval(timer);
  }, [settings.liveStreamEnabled, settings.liveStreamIntervalMs, appendSampleEntry]);

  const handleToggleVpn = useCallback(() => {
    setVpnEnabled((prev) => {
      const next = !prev;
      setLogs((curr) => reevaluateLogs(curr, next, whitelist, settings, appExceptions));
      appendAudit(
        next ? 'vpn_on' : 'vpn_off',
        'Kalkan VPN',
        next ? 'VPN açıldı — beyaz liste dışındaki tüm trafik engelleniyor.' : 'VPN kapatıldı — trafik filtrelenmiyor.'
      );
      showToast(
        next
          ? 'VPN açıldı — beyaz liste dışındaki tüm trafik engelleniyor.'
          : 'VPN kapatıldı — trafik filtrelenmiyor.'
      );
      return next;
    });
  }, [whitelist, settings, appExceptions, appendAudit, showToast]);

  const handleToggleLockdown = useCallback(() => {
    setSettings((prev) => {
      const nextLockdown = !prev.lockdownMode;
      const next = { ...prev, lockdownMode: nextLockdown };
      setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, next, appExceptions));
      appendAudit(
        nextLockdown ? 'lockdown_on' : 'lockdown_off',
        'Tüm trafik',
        nextLockdown
          ? 'Beyaz liste ve uygulama istisnaları silinmeden geçici olarak durduruldu.'
          : 'Geçici tam kilit kapatıldı — kayıtlı kurallar yeniden etkin.'
      );
      showToast(
        nextLockdown
          ? 'Geçici tam kilit açıldı — tüm izinler ve istisnalar durduruldu.'
          : 'Kilit açıldı — kayıtlı kurallarınız yeniden etkin.'
      );
      return next;
    });
  }, [vpnEnabled, whitelist, appExceptions, appendAudit, showToast]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<FirewallSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, next, appExceptions));
        if (typeof patch.lockdownMode === 'boolean' && patch.lockdownMode !== prev.lockdownMode) {
          appendAudit(
            patch.lockdownMode ? 'lockdown_on' : 'lockdown_off',
            'Tüm trafik',
            patch.lockdownMode
              ? 'Ayarlardan geçici tam kilit etkinleştirildi.'
              : 'Ayarlardan geçici tam kilit kapatıldı.'
          );
        }
        return next;
      });
    },
    [vpnEnabled, whitelist, appExceptions, appendAudit]
  );

  const requestMoveToWhitelist = useCallback((rawDomain: string) => {
    const domain = normalizeDomain(rawDomain);
    if (!domain) return;
    setPendingWhitelistDomain(domain);
  }, []);

  const handleConfirmMoveToWhitelist = useCallback(
    (rawDomain: string, options: WhitelistConfirmOptions) => {
      const domain = normalizeDomain(rawDomain);
      setPendingWhitelistDomain(null);
      if (!domain) return;

      const { includeSubdomains, durationMinutes, note } = options;
      const expiresAt = durationMinutes
        ? new Date(Date.now() + durationMinutes * 60_000).toISOString()
        : null;
      const durationLabel = durationMinutes
        ? durationMinutes >= 1440
          ? `${durationMinutes / 1440} gün geçici`
          : durationMinutes >= 60
            ? `${durationMinutes / 60} saat geçici`
            : `${durationMinutes} dk geçici`
        : 'kalıcı';

      setWhitelist((prevRules) => {
        const existing = prevRules.find((r) => normalizeDomain(r.domain) === domain);
        let nextRules: WhitelistRule[];
        let createdId: string | null = null;
        if (existing) {
          nextRules = prevRules.map((r) =>
            r.id === existing.id
              ? {
                  ...r,
                  enabled: true,
                  includeSubdomains,
                  expiresAt,
                  note: note || r.note,
                }
              : r
          );
        } else {
          createdId = `wl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          nextRules = [
            {
              id: createdId,
              domain,
              includeSubdomains,
              enabled: true,
              note,
              addedAt: new Date().toISOString(),
              expiresAt,
              source: 'blacklist_move',
            },
            ...prevRules,
          ];
        }
        setLogs((currLogs) =>
          reevaluateLogs(currLogs, vpnEnabled, nextRules, settings, appExceptions)
        );
        appendAudit(
          'whitelist_add',
          includeSubdomains ? `*.${domain}` : domain,
          `${includeSubdomains ? 'Alt alanlar dahil' : 'Tam eşleşme'} · ${durationLabel}${note ? ` · Not: ${note}` : ''}`
        );

        showToast(
          `${domain} beyaz listeye taşındı (${durationLabel}).`,
          'Geri al',
          () => {
            setWhitelist((latest) => {
              const reverted = createdId
                ? latest.filter((r) => r.id !== createdId)
                : latest.map((r) =>
                    existing && r.id === existing.id ? existing : r
                  );
              setLogs((currLogs) =>
                reevaluateLogs(currLogs, vpnEnabled, reverted, settings, appExceptions)
              );
              return reverted;
            });
          }
        );

        return nextRules;
      });
    },
    [settings, vpnEnabled, appExceptions, appendAudit, showToast]
  );

  const handleMoveBackToBlacklist = useCallback(
    (rawDomain: string) => {
      const domain = normalizeDomain(rawDomain);
      setWhitelist((prevRules) => {
        const nextRules = prevRules.filter((r) => !matchesWhitelistRule(domain, r));
        setLogs((currLogs) =>
          reevaluateLogs(currLogs, vpnEnabled, nextRules, settings, appExceptions)
        );
        appendAudit('whitelist_remove', domain, 'Kullanıcı tarafından kara listeye geri alındı.');
        showToast(`${domain} kara listeye alındı.`);
        return nextRules;
      });
    },
    [vpnEnabled, settings, appExceptions, appendAudit, showToast]
  );

  const handleToggleRule = useCallback(
    (id: string) => {
      setWhitelist((prev) => {
        const next = prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
        const toggled = next.find((r) => r.id === id);
        if (toggled) {
          appendAudit(
            'whitelist_toggle',
            toggled.domain,
            toggled.enabled ? 'Beyaz liste kuralı etkinleştirildi.' : 'Beyaz liste kuralı duraklatıldı.'
          );
        }
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, next, settings, appExceptions));
        return next;
      });
    },
    [vpnEnabled, settings, appExceptions, appendAudit]
  );

  const handleToggleSubdomains = useCallback(
    (id: string) => {
      setWhitelist((prev) => {
        const next = prev.map((r) =>
          r.id === id ? { ...r, includeSubdomains: !r.includeSubdomains } : r
        );
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, next, settings, appExceptions));
        return next;
      });
    },
    [vpnEnabled, settings, appExceptions]
  );

  const handleUpdateNote = useCallback((id: string, note: string) => {
    setWhitelist((prev) => prev.map((r) => (r.id === id ? { ...r, note } : r)));
  }, []);

  const handleDeleteRule = useCallback(
    (id: string) => {
      setWhitelist((prev) => {
        const target = prev.find((r) => r.id === id);
        const next = prev.filter((r) => r.id !== id);
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, next, settings, appExceptions));
        if (target) {
          appendAudit('whitelist_remove', target.domain, 'Beyaz listeden kaldırıldı.');
          showToast(`${target.domain} beyaz listeden kaldırıldı.`);
        }
        return next;
      });
    },
    [vpnEnabled, settings, appExceptions, appendAudit, showToast]
  );

  const handleClearWhitelist = useCallback(() => {
    setWhitelist([]);
    setLogs((curr) => reevaluateLogs(curr, vpnEnabled, [], settings, appExceptions));
    appendAudit('whitelist_clear', 'Tüm beyaz liste', 'Kullanıcı tarafından beyaz listenin tamamı silindi.');
    showToast('Beyaz liste temizlendi — VPN açıkken tüm trafik engelleniyor.');
  }, [vpnEnabled, settings, appExceptions, appendAudit, showToast]);

  const handleToggleAppException = useCallback(
    (id: string) => {
      setAppExceptions((prev) => {
        const next = prev.map((app) => (app.id === id ? { ...app, enabled: !app.enabled } : app));
        const toggled = next.find((a) => a.id === id);
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, settings, next));
        if (toggled) {
          appendAudit(
            toggled.enabled ? 'app_bypass_on' : 'app_bypass_off',
            toggled.name,
            `${toggled.executable} · ${toggled.category}`
          );
          showToast(
            toggled.enabled
              ? `${toggled.name} VPN dışında tutuldu.`
              : `${toggled.name} yeniden VPN kapsamına alındı.`
          );
        }
        return next;
      });
    },
    [vpnEnabled, whitelist, settings, appendAudit, showToast]
  );

  const handleEnableSecurityPreset = useCallback(() => {
    const securitySet = new Set<SecurityAppException['category']>([
      'Antivirüs',
      'Güvenlik Duvarı',
      'Sistem Güvenliği',
    ]);
    setAppExceptions((prev) => {
      const next = prev.map((app) =>
        securitySet.has(app.category) ? { ...app, enabled: true } : app
      );
      setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, settings, next));
      const count = next.filter((a) => securitySet.has(a.category)).length;
      showToast(`${count} güvenlik ve antivirüs uygulaması VPN dışında tutuldu.`);
      return next;
    });
  }, [vpnEnabled, whitelist, settings, showToast]);

  const handleDisableAllSecurityApps = useCallback(() => {
    setAppExceptions((prev) => {
      const next = prev.map((app) => ({ ...app, enabled: false }));
      setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, settings, next));
      showToast('Tüm uygulama istisnaları kapatıldı.');
      return next;
    });
  }, [vpnEnabled, whitelist, settings, showToast]);

  const handleAddCustomAppException = useCallback(
    (input: {
      name: string;
      executable: string;
      category: SecurityAppException['category'];
      domains: string[];
      note: string;
    }) => {
      const exists = appExceptions.some(
        (a) =>
          a.name.toLowerCase() === input.name.toLowerCase() ||
          a.executable.toLowerCase() === input.executable.toLowerCase()
      );
      if (exists) {
        return { ok: false, error: 'Bu uygulama veya süreç zaten listede kayıtlı.' };
      }
      const created: SecurityAppException = {
        id: `app_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: input.name,
        executable: input.executable,
        category: input.category,
        domains: input.domains,
        note: input.note,
        enabled: true,
        isCustom: true,
      };
      const next = [created, ...appExceptions];
      setAppExceptions(next);
      setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, settings, next));
      appendAudit('app_bypass_on', created.name, `${created.executable} · ${created.category}${created.note ? ` · ${created.note}` : ''}`);
      showToast(`${created.name} eklendi ve VPN dışında tutuldu.`);
      return { ok: true };
    },
    [appExceptions, vpnEnabled, whitelist, settings, appendAudit, showToast]
  );

  const handleBypassProcess = useCallback(
    (processName: string) => {
      const cleanName = processName.trim();
      if (!cleanName) return;
      setAppExceptions((prev) => {
        const existing = prev.find(
          (a) =>
            a.name.toLowerCase() === cleanName.toLowerCase() ||
            a.executable.toLowerCase() === cleanName.toLowerCase()
        );
        let next: SecurityAppException[];
        let message: string;
        if (existing) {
          const nextEnabled = !existing.enabled;
          next = prev.map((a) => (a.id === existing.id ? { ...a, enabled: nextEnabled } : a));
          appendAudit(
            nextEnabled ? 'app_bypass_on' : 'app_bypass_off',
            existing.name,
            'Trafik günlüğünden güncellendi.'
          );
          message = nextEnabled
            ? `${existing.name} VPN dışında tutuldu.`
            : `${existing.name} yeniden VPN kapsamına alındı.`;
        } else {
          const created: SecurityAppException = {
            id: `app_proc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            executable: cleanName,
            category: 'Özel',
            domains: [],
            note: 'Trafik günlüğünden VPN dışına alındı',
            enabled: true,
            isCustom: true,
          };
          next = [created, ...prev];
          appendAudit('app_bypass_on', cleanName, 'Trafik günlüğünden VPN dışına alındı.');
          message = `${cleanName} uygulaması VPN dışında tutuldu.`;
        }
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, settings, next));
        showToast(message);
        return next;
      });
    },
    [vpnEnabled, whitelist, settings, appendAudit, showToast]
  );

  const handleDeleteAppException = useCallback(
    (id: string) => {
      setAppExceptions((prev) => {
        const target = prev.find((a) => a.id === id);
        const next = prev.filter((a) => a.id !== id);
        setLogs((curr) => reevaluateLogs(curr, vpnEnabled, whitelist, settings, next));
        if (target) {
          appendAudit('app_delete', target.name, 'Uygulama istisnası listeden silindi.');
          showToast(`${target.name} istisnalardan kaldırıldı.`);
        }
        return next;
      });
    },
    [vpnEnabled, whitelist, settings, appendAudit, showToast]
  );

  const handleTestDomain = useCallback(
    (rawDomain: string) => {
      const domain = normalizeDomain(rawDomain);
      const evaluation = evaluateDomain(
        domain,
        vpnEnabled,
        whitelist,
        settings,
        undefined,
        appExceptions
      );
      const nowIso = new Date().toISOString();

      setLogs((prev) => {
        const entry: TrafficLogEntry = {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          domain,
          ip: createSyntheticIp(domain),
          protocol: 'HTTPS',
          port: 443,
          category: inferCategory(domain),
          processName: evaluation.bypassApp ?? 'Bağlantı Testi',
          requestCount: 1,
          bytesAttempted: 4800,
          firstSeen: nowIso,
          lastSeen: nowIso,
          lastDecision: evaluation.action,
          matchedRule: evaluation.matchedRule,
          bypassApp: evaluation.bypassApp,
        };
        const bounded = enforceFifoLimit([entry, ...prev], MAX_TRAFFIC_LOG_ROWS);
        if (bounded.evicted > 0) {
          setEvictedTotal((c) => c + bounded.evicted);
        }
        return bounded.entries;
      });

      return {
        domain,
        action: evaluation.action,
        reason: evaluation.reason,
        matchedRule: evaluation.matchedRule,
      };
    },
    [vpnEnabled, whitelist, settings, appExceptions]
  );

  const handleImportBackup = useCallback(
    (
      rules: WhitelistRule[],
      nextSettings?: FirewallSettings,
      nextAppExceptions?: SecurityAppException[],
      nextAuditLog?: AuditLogEntry[]
    ) => {
      const cleanedRules: WhitelistRule[] = rules
        .filter((r) => r && typeof r.domain === 'string' && isValidDomainOrIp(r.domain).valid)
        .map((r, i) => ({
          id: r.id || `wl_imp_${Date.now()}_${i}`,
          domain: normalizeDomain(r.domain),
          includeSubdomains: Boolean(r.includeSubdomains),
          enabled: r.enabled !== false,
          note: typeof r.note === 'string' ? r.note : '',
          addedAt: r.addedAt || new Date().toISOString(),
          expiresAt: typeof r.expiresAt === 'string' ? r.expiresAt : null,
          source: r.source || 'import',
        }));

      const mergedSettings = nextSettings ? { ...DEFAULT_SETTINGS, ...nextSettings } : settings;
      const mergedApps = nextAppExceptions
        ? nextAppExceptions.filter((a) => a && typeof a.name === 'string' && typeof a.executable === 'string')
        : appExceptions;

      setWhitelist(cleanedRules);
      if (nextSettings) setSettings(mergedSettings);
      if (nextAppExceptions) setAppExceptions(mergedApps);
      if (nextAuditLog) setAuditLog(nextAuditLog.slice(0, MAX_AUDIT_ROWS));
      setLogs((curr) => reevaluateLogs(curr, vpnEnabled, cleanedRules, mergedSettings, mergedApps));
      appendAudit(
        'backup_import',
        'JSON Yedek',
        `${cleanedRules.length} kural${nextAppExceptions ? `, ${mergedApps.length} uygulama istisnası` : ''} geri yüklendi.`
      );
      return {
        ok: true,
        message: `${cleanedRules.length} beyaz liste kuralı${nextAppExceptions ? ` ve ${mergedApps.length} uygulama istisnası` : ''} başarıyla geri yüklendi.`,
      };
    },
    [settings, vpnEnabled, appExceptions, appendAudit]
  );

  const handleResetAll = useCallback(() => {
    setVpnEnabled(true);
    setSettings(DEFAULT_SETTINGS);
    setWhitelist(INITIAL_WHITELIST);
    setAppExceptions(DEFAULT_SECURITY_APPS);
    setAuditLog([]);
    setLogs(INITIAL_LOGS);
  }, []);

  const bypassedAppsCount = useMemo(
    () => appExceptions.filter((a) => a.enabled).length,
    [appExceptions]
  );

  const { blockedCount, uniqueDomainCount } = useMemo(() => {
    let blocked = 0;
    const seen = new Set<string>();
    for (let i = 0; i < logs.length; i++) {
      if (logs[i].lastDecision === 'blocked') blocked++;
      seen.add(normalizeDomain(logs[i].domain));
    }
    return { blockedCount: blocked, uniqueDomainCount: seen.size };
  }, [logs]);

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === view)?.label ?? 'Genel Bakış';

  const isDarkEffective =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleQuickTheme = () => {
    setTheme(isDarkEffective ? 'light' : 'dark');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0B1117] dark:text-slate-100">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E151E] flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static lg:z-auto ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => {
              setView('overview');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shield className="w-5 h-5 text-emerald-600 dark:text-emerald-400" strokeWidth={2.2} aria-hidden="true" />
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Kalkan VPN
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Menüyü kapat"
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Ana menü">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            const countText =
              item.id === 'blacklist'
                ? blockedCount
                : item.id === 'unique'
                  ? uniqueDomainCount
                  : item.id === 'whitelist'
                    ? whitelist.filter((w) => w.enabled).length
                    : item.id === 'apps'
                      ? bypassedAppsCount
                      : item.id === 'history'
                        ? auditLog.length
                        : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {countText !== null && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {countText}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Koruma durumu</span>
            <span
              className={
                vpnEnabled
                  ? 'font-medium text-emerald-600 dark:text-emerald-400'
                  : 'font-medium text-slate-500 dark:text-slate-400'
              }
            >
              {vpnEnabled ? 'Açık' : 'Kapalı'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-snug">
            {vpnEnabled
              ? 'Beyaz liste dışındaki tüm trafik engelleniyor.'
              : 'İnternet trafiği serbest.'}
          </p>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B1117]/90 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menüyü aç"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {currentNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleLockdown}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.lockdownMode
                  ? 'border-red-500/70 bg-red-600 text-white hover:bg-red-700'
                  : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {settings.lockdownMode ? (
                <>
                  <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Kilidi Aç</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tümünü Kilitle</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={toggleQuickTheme}
              aria-label={isDarkEffective ? 'Aydınlık moda geç' : 'Karanlık moda geç'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDarkEffective ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleVpn}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                vpnEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Power className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{vpnEnabled ? 'VPN Açık' : 'VPN Kapalı'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {vpnEnabled && settings.lockdownMode && (
            <div className="mb-6 rounded-xl border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-red-800 dark:text-red-200">
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Geçici tam kilit etkin: beyaz liste kurallarınız ve uygulama istisnalarınız silinmeden durduruldu.
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleLockdown}
                className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kilidi Aç
              </button>
            </div>
          )}

          {view === 'overview' && (
            <OverviewView
              vpnEnabled={vpnEnabled}
              onToggleVpn={handleToggleVpn}
              onToggleLockdown={handleToggleLockdown}
              logs={logs}
              whitelist={whitelist}
              appExceptions={appExceptions}
              settings={settings}
              bypassedAppsCount={bypassedAppsCount}
              onMoveToWhitelist={requestMoveToWhitelist}
              onTestDomain={handleTestDomain}
              onNavigate={setView}
              onSimulateBurst={() => {
                appendSampleEntry(4);
                showToast('4 yeni örnek trafik isteği eklendi.');
              }}
            />
          )}

          {view === 'blacklist' && (
            <BlacklistView
              logs={logs}
              maxRows={MAX_TRAFFIC_LOG_ROWS}
              evictedTotal={evictedTotal}
              vpnEnabled={vpnEnabled}
              liveStreamEnabled={settings.liveStreamEnabled}
              onToggleLiveStream={() =>
                handleUpdateSettings({ liveStreamEnabled: !settings.liveStreamEnabled })
              }
              onSimulateBurst={() => {
                appendSampleEntry(5);
                showToast('5 yeni örnek trafik isteği yakalandı.');
              }}
              onRunFifoTest={handleAppendFifoTest}
              onMergeDuplicates={handleMergeDuplicates}
              onOpenUniqueDomains={() => setView('unique')}
              onMoveToWhitelist={requestMoveToWhitelist}
              onMoveBackToBlacklist={handleMoveBackToBlacklist}
              onBypassProcess={handleBypassProcess}
              onDeleteLog={(id) => setLogs((prev) => prev.filter((l) => l.id !== id))}
              onClearLogs={() => {
                setLogs([]);
                setEvictedTotal(0);
                showToast('Trafik günlüğü temizlendi.');
              }}
            />
          )}

          {view === 'unique' && (
            <UniqueDomainsView
              logs={logs}
              vpnEnabled={vpnEnabled}
              onMoveToWhitelist={requestMoveToWhitelist}
              onMoveBackToBlacklist={handleMoveBackToBlacklist}
              onBypassProcess={handleBypassProcess}
              onNavigate={setView}
            />
          )}

          {view === 'whitelist' && (
            <WhitelistView
              whitelist={whitelist}
              lockdownMode={settings.lockdownMode}
              onToggleRule={handleToggleRule}
              onToggleSubdomains={handleToggleSubdomains}
              onUpdateNote={handleUpdateNote}
              onDeleteRule={handleDeleteRule}
              onClearWhitelist={handleClearWhitelist}
              onNavigate={setView}
            />
          )}

          {view === 'apps' && (
            <AppExceptionsView
              apps={appExceptions}
              vpnEnabled={vpnEnabled}
              lockdownMode={settings.lockdownMode}
              onToggleApp={handleToggleAppException}
              onEnableSecurityPreset={handleEnableSecurityPreset}
              onDisableAll={handleDisableAllSecurityApps}
              onAddCustomApp={handleAddCustomAppException}
              onDeleteApp={handleDeleteAppException}
              onNavigate={setView}
            />
          )}

          {view === 'history' && (
            <AuditLogView
              entries={auditLog}
              onClear={() => {
                setAuditLog([]);
                showToast('Karar geçmişi temizlendi.');
              }}
            />
          )}

          {view === 'export' && (
            <ExportView
              whitelist={whitelist}
              appExceptions={appExceptions}
              settings={settings}
              vpnEnabled={vpnEnabled}
            />
          )}

          {view === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              theme={theme}
              onChangeTheme={setTheme}
              whitelist={whitelist}
              appExceptions={appExceptions}
              auditLog={auditLog}
              onImportBackup={handleImportBackup}
              onResetAll={handleResetAll}
            />
          )}
        </main>
      </div>

      <ConfirmWhitelistModal
        domain={pendingWhitelistDomain}
        defaultIncludeSubdomains={settings.autoSubdomainOnMove}
        onCancel={() => setPendingWhitelistDomain(null)}
        onConfirm={handleConfirmMoveToWhitelist}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm flex items-center gap-3 px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17212E] text-sm text-slate-900 dark:text-slate-100 shadow-lg"
        >
          <span className="leading-snug">{toast.message}</span>
          {toast.onUndo && toast.undoLabel && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                setToast(null);
              }}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {toast.undoLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
