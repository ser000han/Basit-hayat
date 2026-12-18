import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Plus, Search, Trash2 } from 'lucide-react';
import type { TrafficCategory, TrafficLogEntry } from '../types';
import { formatBytes, formatTime } from '../utils/firewall';
import { DomainLogo } from './DomainLogo';

interface BlacklistViewProps {
  logs: TrafficLogEntry[];
  maxRows: number;
  evictedTotal: number;
  vpnEnabled: boolean;
  liveStreamEnabled: boolean;
  onToggleLiveStream: () => void;
  onSimulateBurst: () => void;
  onRunFifoTest: (count: number) => void;
  onMergeDuplicates: () => void;
  onOpenUniqueDomains: () => void;
  onMoveToWhitelist: (domain: string) => void;
  onMoveBackToBlacklist: (domain: string) => void;
  onBypassProcess: (processName: string) => void;
  onDeleteLog: (id: string) => void;
  onClearLogs: () => void;
}

type StatusFilter = 'all' | 'blocked' | 'allowed';

const CATEGORIES: Array<'Tümü' | TrafficCategory> = [
  'Tümü',
  'İzleyici',
  'Reklam',
  'Sosyal Medya',
  'Akış / Medya',
  'Genel Web',
  'Sistem',
  'Geliştirici',
  'E-Posta',
  'Doğrudan IP',
];

const PAGE_SIZES = [50, 100, 250] as const;

export function BlacklistView({
  logs,
  maxRows,
  evictedTotal,
  vpnEnabled,
  liveStreamEnabled,
  onToggleLiveStream,
  onSimulateBurst,
  onRunFifoTest,
  onMergeDuplicates,
  onOpenUniqueDomains,
  onMoveToWhitelist,
  onMoveBackToBlacklist,
  onBypassProcess,
  onDeleteLog,
  onClearLogs,
}: BlacklistViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('blocked');
  const [categoryFilter, setCategoryFilter] = useState<'Tümü' | TrafficCategory>('Tümü');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(100);

  const counts = useMemo(() => {
    let blocked = 0;
    const seenDomains = new Set<string>();
    for (let i = 0; i < logs.length; i++) {
      if (logs[i].lastDecision === 'blocked') blocked++;
      seenDomains.add(logs[i].domain.toLowerCase());
    }
    const unique = seenDomains.size;
    const duplicates = logs.length - unique;
    return { all: logs.length, blocked, allowed: logs.length - blocked, unique, duplicates };
  }, [logs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = logs.filter((entry) => {
      if (statusFilter === 'blocked' && entry.lastDecision !== 'blocked') return false;
      if (statusFilter === 'allowed' && entry.lastDecision !== 'allowed') return false;
      if (categoryFilter !== 'Tümü' && entry.category !== categoryFilter) return false;
      if (q) {
        return (
          entry.domain.toLowerCase().includes(q) ||
          entry.ip.toLowerCase().includes(q) ||
          entry.processName.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return list;
  }, [logs, query, statusFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageItems = useMemo(
    () => filtered.slice(pageStart, pageStart + pageSize),
    [filtered, pageStart, pageSize]
  );

  const fillRatio = Math.min(100, Math.round((logs.length / maxRows) * 100));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Kara Liste ve Trafik Günlüğü
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {logs.length.toLocaleString('tr-TR')} / {maxRows.toLocaleString('tr-TR')} satır · İlk giren ilk çıkar (FIFO)
            {evictedTotal > 0 ? ` · ${evictedTotal.toLocaleString('tr-TR')} eski kayıt silindi` : ''}
            {logs.length > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <button
                  type="button"
                  onClick={onOpenUniqueDomains}
                  className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline underline-offset-4 cursor-pointer"
                >
                  Bu ağa gelen farklı alan adları ({counts.unique.toLocaleString('tr-TR')})
                </button>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleLiveStream}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {liveStreamEnabled ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Canlı akışı duraklat</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Canlı akışı başlat</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSimulateBurst}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Trafik simüle et</span>
          </button>

          <button
            type="button"
            onClick={() => onRunFifoTest(1000)}
            className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            +1.000 satır ekle
          </button>

          <button
            type="button"
            onClick={() => {
              onClearLogs();
              setPage(1);
            }}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111923] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tüm Kayıtları Sil</span>
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800/80" aria-hidden="true">
          <div
            className={`h-full transition-all duration-300 ${
              fillRatio >= 100
                ? 'bg-amber-500'
                : 'bg-emerald-500'
            }`}
            style={{ width: `${fillRatio}%` }}
          />
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1117] self-start shrink-0">
            {(
              [
                { id: 'blocked', label: `Engellenen (${counts.blocked.toLocaleString('tr-TR')})` },
                { id: 'all', label: `Tümü (${counts.all.toLocaleString('tr-TR')})` },
                { id: 'allowed', label: `Beyaz Liste (${counts.allowed.toLocaleString('tr-TR')})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Alan adı, IP veya uygulama ara..."
                aria-label="Kara listede ara"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as 'Tümü' | TrafficCategory);
                setPage(1);
              }}
              aria-label="Kategori filtresi"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                onMergeDuplicates();
                setPage(1);
              }}
              disabled={logs.length === 0}
              className="px-2 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline-offset-4 hover:underline disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
            >
              {counts.duplicates > 0
                ? `Aynı alan adlarını birleştir (${counts.duplicates.toLocaleString('tr-TR')})`
                : 'Aynı alan adlarını birleştir'}
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Eşleşen trafik kaydı bulunamadı
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {vpnEnabled
                ? 'Arama filtresini değiştirin veya yeni örnek trafik oluşturun.'
                : 'VPN kapalı olduğu için trafik şu anda engellenmiyor.'}
            </p>
            {(query || categoryFilter !== 'Tümü' || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategoryFilter('Tümü');
                  setStatusFilter('all');
                  setPage(1);
                }}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Filtreleri sıfırla
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="px-5 py-3">Alan adı</th>
                    <th className="px-4 py-3 hidden md:table-cell">Kategori</th>
                    <th className="px-4 py-3 hidden sm:table-cell">Protokol</th>
                    <th className="px-4 py-3 text-right">İstek</th>
                    <th className="px-4 py-3 hidden lg:table-cell text-right">Boyut</th>
                    <th className="px-4 py-3 hidden xl:table-cell text-right">Son görülme</th>
                    <th className="px-4 py-3">Durum</th>
                    <th className="px-5 py-3 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {pageItems.map((entry) => {
                    const isBlocked = entry.lastDecision === 'blocked';
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <DomainLogo domain={entry.domain} category={entry.category} />
                            <div className="min-w-0">
                              <div className="font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                                {entry.domain}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onBypassProcess(entry.processName)}
                                  title={`${entry.processName} uygulamasını VPN dışında tut`}
                                  className="hover:text-sky-600 dark:hover:text-sky-400 hover:underline underline-offset-2 cursor-pointer"
                                >
                                  {entry.processName}
                                </button>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{entry.ip}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {entry.category}
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {entry.protocol}:{entry.port}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {entry.requestCount}
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatBytes(entry.bytesAttempted)}
                        </td>
                        <td className="px-4 py-3 hidden xl:table-cell text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatTime(entry.lastSeen)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              isBlocked
                                ? 'text-red-600 dark:text-red-400'
                                : entry.bypassApp
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isBlocked
                              ? 'Engellendi'
                              : entry.bypassApp
                                ? 'VPN dışı'
                                : 'İzin verildi'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            {isBlocked ? (
                              <button
                                type="button"
                                onClick={() => onMoveToWhitelist(entry.domain)}
                                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline-offset-4 hover:underline cursor-pointer"
                              >
                                Beyaz listeye taşı
                              </button>
                            ) : entry.bypassApp ? (
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                Uygulama istisnası
                              </span>
                            ) : vpnEnabled ? (
                              <button
                                type="button"
                                onClick={() => onMoveBackToBlacklist(entry.domain)}
                                className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 underline-offset-4 hover:underline cursor-pointer"
                              >
                                Kara listeye al
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">VPN kapalı</span>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteLog(entry.id)}
                              aria-label={`${entry.domain} kaydını sil`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3 tabular-nums">
                <span>
                  {(pageStart + 1).toLocaleString('tr-TR')}–
                  {Math.min(pageStart + pageSize, filtered.length).toLocaleString('tr-TR')} /{' '}
                  {filtered.length.toLocaleString('tr-TR')} satır
                </span>
                <span aria-hidden="true">·</span>
                <label className="inline-flex items-center gap-1.5">
                  <span>Sayfa başına</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-slate-700 dark:text-slate-200 text-xs cursor-pointer"
                  >
                    {PAGE_SIZES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="inline-flex items-center gap-1.5 self-start sm:self-auto">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Önceki</span>
                </button>
                <span className="px-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
