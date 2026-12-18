import { useRef, useState, type ChangeEvent } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import type {
  AuditLogEntry,
  FirewallSettings,
  SecurityAppException,
  ThemeMode,
  WhitelistRule,
} from '../types';
import { downloadTextFile } from '../utils/firewall';

interface SettingsViewProps {
  settings: FirewallSettings;
  onUpdateSettings: (patch: Partial<FirewallSettings>) => void;
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  whitelist: WhitelistRule[];
  appExceptions: SecurityAppException[];
  auditLog: AuditLogEntry[];
  onImportBackup: (
    rules: WhitelistRule[],
    nextSettings?: FirewallSettings,
    nextAppExceptions?: SecurityAppException[],
    nextAuditLog?: AuditLogEntry[]
  ) => { ok: boolean; message: string };
  onResetAll: () => void;
}

interface SwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}

function SwitchRow({ title, description, checked, onChange }: SwitchRowProps) {
  return (
    <div className="py-4 flex items-center justify-between gap-4">
      <div className="max-w-xl">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onChange}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
            checked ? 'translate-x-5.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  settings,
  onUpdateSettings,
  theme,
  onChangeTheme,
  whitelist,
  appExceptions,
  auditLog,
  onImportBackup,
  onResetAll,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExportJson = () => {
    const payload = {
      app: 'Kalkan VPN',
      version: 2,
      exportedAt: new Date().toISOString(),
      settings,
      whitelist,
      appExceptions,
      auditLog,
    };
    downloadTextFile(
      'kalkan-vpn-yedek.json',
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    setBackupMessage({ ok: true, text: 'Yedek dosyası (beyaz liste, uygulama istisnaları, ayarlar ve karar geçmişi) indirildi.' });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.whitelist)) {
          setBackupMessage({ ok: false, text: 'Geçersiz yedek dosyası biçimi.' });
          return;
        }
        const parsedApps = Array.isArray(parsed.appExceptions) ? parsed.appExceptions : undefined;
        const parsedAudit = Array.isArray(parsed.auditLog) ? parsed.auditLog : undefined;
        const res = onImportBackup(parsed.whitelist, parsed.settings, parsedApps, parsedAudit);
        setBackupMessage({ ok: res.ok, text: res.message });
      } catch {
        setBackupMessage({ ok: false, text: 'JSON dosyası okunamadı.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Ayarlar
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Güvenlik duvarı sıkılık kurallarını, görünümü ve yedekleme seçeneklerini yapılandırın.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80">
        <SwitchRow
          title="Varsayılan tüm trafiği engelle"
          description="VPN açıkken beyaz listede yer almayan tüm alan adı ve bağlantılar eksiksiz olarak engellenip kara listeye alınır."
          checked={settings.strictBlockAll}
          onChange={() => onUpdateSettings({ strictBlockAll: !settings.strictBlockAll })}
        />
        <SwitchRow
          title="Geçici tam kilit (silmeden durdur)"
          description="Etkin olduğunda beyaz liste kuralları ve uygulama istisnaları silinmeden geçici olarak yok sayılır; tüm trafik yeniden engellenir."
          checked={settings.lockdownMode}
          onChange={() => onUpdateSettings({ lockdownMode: !settings.lockdownMode })}
        />
        <SwitchRow
          title="Doğrudan IP bağlantılarını engelle"
          description="Alan adı olmadan doğrudan IP adresi üzerinden yapılan çıkış denemelerini otomatik olarak engeller."
          checked={settings.blockDirectIp}
          onChange={() => onUpdateSettings({ blockDirectIp: !settings.blockDirectIp })}
        />
        <SwitchRow
          title="DNS Kill-Switch"
          description="Dışa aktarılan güvenlik duvarı kurallarında sistem DNS isteklerinin yalnızca yerel tünel üzerinden gitmesini zorunlu kılar."
          checked={settings.dnsKillSwitch}
          onChange={() => onUpdateSettings({ dnsKillSwitch: !settings.dnsKillSwitch })}
        />
        <SwitchRow
          title="IPv6 sızıntı koruması"
          description="IPv6 üzerinden oluşabilecek filtre dışı bağlantıları engelleme şablonlarına dahil eder."
          checked={settings.blockIpv6Leak}
          onChange={() => onUpdateSettings({ blockIpv6Leak: !settings.blockIpv6Leak })}
        />
        <SwitchRow
          title="Beyaz listeye taşırken alt alan adlarını varsayılan seç"
          description="Kapalıyken (önerilen) onay penceresi yalnızca tam alan adı eşleşmesiyle başlar; isterseniz her seferinde alt alan adlarını elle işaretleyebilirsiniz."
          checked={settings.autoSubdomainOnMove}
          onChange={() => onUpdateSettings({ autoSubdomainOnMove: !settings.autoSubdomainOnMove })}
        />
        <SwitchRow
          title="Canlı trafik simülasyonu"
          description="Panel açıkken kara listenin otomatik nasıl dolduğunu göstermek için düzenli aralıklarla örnek istekler üretir."
          checked={settings.liveStreamEnabled}
          onChange={() => onUpdateSettings({ liveStreamEnabled: !settings.liveStreamEnabled })}
        />
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] p-6">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Görünüm teması
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
          Arayüz karanlık mod desteğiyle gelir; tercihiniz tarayıcınızda saklanır.
        </p>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1117]">
          {(
            [
              { id: 'dark', label: 'Karanlık' },
              { id: 'light', label: 'Aydınlık' },
              { id: 'system', label: 'Sistem' },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onChangeTheme(option.id)}
              className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                theme === option.id
                  ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Yedekleme ve sıfırlama
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Beyaz listenizi, uygulama istisnalarınızı, ayarlarınızı ve karar geçmişinizi JSON olarak yedekleyip geri yükleyebilirsiniz.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>JSON Yedek İndir</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Yedekten Geri Yükle</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Varsayılana Dön</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetAll();
                  setConfirmReset(false);
                  setBackupMessage({ ok: true, text: 'Tüm ayarlar ve listeler varsayılana sıfırlandı.' });
                }}
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white whitespace-nowrap cursor-pointer"
              >
                Sıfırlamayı Onayla
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer"
              >
                Vazgeç
              </button>
            </div>
          )}
        </div>

        {backupMessage && (
          <p
            className={`text-xs ${
              backupMessage.ok
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {backupMessage.text}
          </p>
        )}
      </section>
    </div>
  );
}
