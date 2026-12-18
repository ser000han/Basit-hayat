import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Lock,
  LockOpen,
  Power,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import type { FirewallSettings, NavView, SecurityAppException, TrafficLogEntry, WhitelistRule } from '../types';
import { evaluateDomain, formatBytes, formatTime, isValidDomainOrIp } from '../utils/firewall';
import { DomainLogo } from './DomainLogo';

interface OverviewViewProps {
  vpnEnabled: boolean;
  onToggleVpn: () => void;
  onToggleLockdown: () => void;
  logs: TrafficLogEntry[];
  whitelist: WhitelistRule[];
  appExceptions: SecurityAppException[];
  settings: FirewallSettings;
  bypassedAppsCount: number;
  onMoveToWhitelist: (domain: string, includeSubdomains?: boolean) => void;
  onTestDomain: (domain: string) => {
    domain: string;
    action: 'blocked' | 'allowed';
    reason: string;
    matchedRule?: string;
  };
  onNavigate: (view: NavView) => void;
  onSimulateBurst: () => void;
}

export function OverviewView({
  vpnEnabled,
  onToggleVpn,
  onToggleLockdown,
  logs,
  whitelist,
  appExceptions,
  settings,
  bypassedAppsCount,
  onMoveToWhitelist,
  onTestDomain,
  onNavigate,
  onSimulateBurst,
}: OverviewViewProps) {
  const [testInput, setTestInput] = useState('');
  const [testError, setTestError] = useState<string | null>(null);
  const [testedDomain, setTestedDomain] = useState<string | null>(null);
  const liveTestEval = testedDomain
    ? evaluateDomain(testedDomain, vpnEnabled, whitelist, settings, undefined, appExceptions)
    : null;
  const testResult =
    testedDomain && liveTestEval
      ? { domain: testedDomain, ...liveTestEval }
      : null;

  const blockedLogs = logs.filter((l) => l.lastDecision === 'blocked');
  const totalBlockedRequests = blockedLogs.reduce((sum, l) => sum + l.requestCount, 0);
  const totalAllowedRequests = logs
    .filter((l) => l.lastDecision === 'allowed')
    .reduce((sum, l) => sum + l.requestCount, 0);
  const totalBlockedBytes = blockedLogs.reduce((sum, l) => sum + l.bytesAttempted, 0);
  const activeWhitelistCount = whitelist.filter((w) => w.enabled).length;

  const recentBlocked = blockedLogs
    .slice()
    .sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
    .slice(0, 8);

  const handleTestSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = isValidDomainOrIp(testInput);
    if (!check.valid) {
      setTestError(check.error ?? 'Geçersiz alan adı.');
      setTestedDomain(null);
      return;
    }
    setTestError(null);
    const result = onTestDomain(check.normalized);
    setTestedDomain(result.domain);
    setTestInput('');
  };

  const protectionHeadline = !vpnEnabled
    ? 'VPN koruması kapalı'
    : settings.lockdownMode
      ? 'Geçici tam kilit etkin'
      : settings.strictBlockAll
        ? 'Tüm internet trafiği engelleniyor'
        : 'VPN açık, katı engelleme kapalı';

  const protectionSub = !vpnEnabled
    ? 'Trafik şu anda filtrelenmeden geçiyor. Tüm bağlantıları kilitlemek ve sadece beyaz listeye izin vermek için korumayı başlatın.'
    : settings.lockdownMode
      ? 'Beyaz liste kurallarınız ve uygulama istisnalarınız silinmeden geçici olarak durduruldu. Kilidi açtığınızda tüm kurallarınız olduğu gibi geri döner.'
      : settings.strictBlockAll
        ? activeWhitelistCount === 0
          ? 'Beyaz liste şu anda boş. Tüm alan adları ve web siteleri eksiksiz engelleniyor ve kara listede toplanıyor; izin vermek istediklerinizi kara listeden taşıyabilirsiniz.'
          : `Yalnızca beyaz listedeki ${activeWhitelistCount} aktif alan adı kuralına erişim serbest. Diğer tüm istekler otomatik olarak kara listeye düşüyor.`
        : 'Varsayılan tüm trafiği engelleme modu ayarlardan kapatılmış durumda.';

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 sm:gap-8">
            <button
              type="button"
              onClick={onToggleVpn}
              aria-pressed={vpnEnabled}
              aria-label={vpnEnabled ? 'VPN korumasını kapat' : 'VPN korumasını aç'}
              className={`group relative shrink-0 flex flex-col items-center justify-center w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#111923] cursor-pointer ${
                vpnEnabled
                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 focus-visible:ring-emerald-500 shadow-[0_0_0_8px_rgba(16,185,129,0.08)]'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 focus-visible:ring-slate-400'
              }`}
            >
              <Power className="w-9 h-9 sm:w-10 sm:h-10 transition-transform duration-200 group-hover:scale-105" strokeWidth={2} />
              <span className="mt-1.5 text-xs font-semibold whitespace-nowrap">
                {vpnEnabled ? 'Açık' : 'Kapalı'}
              </span>
            </button>

            <div className="space-y-2 max-w-xl">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                {vpnEnabled ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <ShieldOff className="w-4 h-4 text-slate-500" aria-hidden="true" />
                )}
                <span>{vpnEnabled ? 'Koruma etkin' : 'Koruma devre dışı'}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.strictBlockAll ? 'Varsayılan engelleme modu' : 'Özel mod'}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
                {protectionHeadline}
              </h1>
              <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                {protectionSub}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap lg:flex-col gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleVpn}
              className={`px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                vpnEnabled
                  ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {vpnEnabled ? 'VPN’i Kapat' : 'VPN’i Aç'}
            </button>
            <button
              type="button"
              onClick={onToggleLockdown}
              className={`inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.lockdownMode
                  ? 'border-red-500/70 bg-red-600 text-white hover:bg-red-700'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80'
              }`}
            >
              {settings.lockdownMode ? (
                <>
                  <LockOpen className="w-4 h-4" aria-hidden="true" />
                  <span>Kilidi Aç</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>Tümünü Kilitle</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('whitelist')}
              className="px-5 py-2.5 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Beyaz Listeyi Yönet
            </button>
            <button
              type="button"
              onClick={() => onNavigate('apps')}
              className="px-2 py-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer lg:text-center"
            >
              {bypassedAppsCount > 0
                ? `VPN dışı uygulamalar (${bypassedAppsCount})`
                : 'Uygulamaları VPN dışında tut'}
            </button>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-slate-200 lg:dark:divide-slate-800">
          <div className="lg:pr-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Engellenen istek</p>
            <p className="mt-1.5 text-2xl font-semibold text-red-600 dark:text-red-400 tabular-nums">
              {totalBlockedRequests.toLocaleString('tr-TR')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formatBytes(totalBlockedBytes)} veri durduruldu
            </p>
          </div>

          <div className="lg:px-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">İzin verilen istek</p>
            <p className="mt-1.5 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {totalAllowedRequests.toLocaleString('tr-TR')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Beyaz liste veya kapalı VPN
            </p>
          </div>

          <div className="lg:px-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Kara listedeki alan adı</p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {blockedLogs.length.toLocaleString('tr-TR')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Otomatik yakalanan trafik
            </p>
          </div>

          <div className="lg:pl-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Aktif beyaz liste kuralı</p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {activeWhitelistCount.toLocaleString('tr-TR')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Toplam {whitelist.length} kayıtlı kural
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bağlantı testi yap
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Bir alan adı girin; güvenlik duvarı kararı anında uygulanır ve trafik listesine kaydedilir.
            </p>
          </div>
          <button
            type="button"
            onClick={onSimulateBurst}
            className="self-start sm:self-auto px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Örnek trafik üret
          </button>
        </div>

        <form onSubmit={handleTestSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="domain-test-input" className="sr-only">
              Test edilecek alan adı
            </label>
            <input
              id="domain-test-input"
              type="text"
              value={testInput}
              onChange={(e) => {
                setTestInput(e.target.value);
                if (testError) setTestError(null);
              }}
              placeholder="ornek.com veya alt.alanadi.com"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bağlantıyı Test Et
          </button>
        </form>

        {testError && (
          <p className="mt-2.5 text-xs text-red-600 dark:text-red-400">{testError}</p>
        )}

        {testResult && (
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm">
              {testResult.action === 'blocked' ? (
                <ShieldAlert className="w-4 h-4 mt-0.5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              )}
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  <span className="font-mono">{testResult.domain}</span>
                  <span className="mx-2 text-slate-400" aria-hidden="true">·</span>
                  <span
                    className={
                      testResult.action === 'blocked'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    {testResult.action === 'blocked' ? 'Engellendi' : 'İzin verildi'}
                  </span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {testResult.reason}
                </p>
              </div>
            </div>
            {testResult.action === 'blocked' && (
              <button
                type="button"
                onClick={() => {
                  onMoveToWhitelist(testResult.domain);
                }}
                className="self-start sm:self-auto text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Beyaz listeye taşı
              </button>
            )}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Son engellenen trafik (Kara liste)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Beyaz listede olmayan tüm alan adları otomatik olarak burada listelenir.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('blacklist')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Tümünü gör</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {recentBlocked.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Shield className="w-8 h-8 mx-auto text-slate-400 mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Engellenen trafik kaydı bulunmuyor
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {vpnEnabled
                ? 'Yeni bir bağlantı testi yapın veya örnek trafik üretin.'
                : 'Trafiği engellemeye başlamak için VPN’i açın.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-6 py-3">Alan adı</th>
                  <th className="px-4 py-3 hidden sm:table-cell">Kategori</th>
                  <th className="px-4 py-3 text-right">İstek</th>
                  <th className="px-4 py-3 hidden md:table-cell text-right">Son görülme</th>
                  <th className="px-6 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {recentBlocked.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <DomainLogo domain={entry.domain} category={entry.category} />
                        <div className="min-w-0">
                          <div className="font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                            {entry.domain}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
                            <span className="font-mono">{entry.ip}</span>
                            <span aria-hidden="true">·</span>
                            <span>{entry.protocol}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-red-600 dark:text-red-400">Engellendi</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 hidden sm:table-cell text-xs text-slate-600 dark:text-slate-400">
                      {entry.category}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {entry.requestCount}
                    </td>
                    <td className="px-4 py-3.5 hidden md:table-cell text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatTime(entry.lastSeen)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onMoveToWhitelist(entry.domain)}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline-offset-4 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Beyaz listeye taşı
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-1 text-xs text-slate-500 dark:text-slate-400">
        <p className="max-w-3xl leading-relaxed">
          Bu web arayüzü canlı kural motoru ve trafik simülasyonu çalıştırır. Cihazınızda uygulamak için Kalkan VPN’in kendi bağımsız kural ve yapılandırma dosyalarını dışa aktarabilirsiniz.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('export')}
          className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Kural dışa aktar</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
