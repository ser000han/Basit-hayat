import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { NavView, TrafficAction, TrafficCategory, TrafficLogEntry } from '../types';
import { formatBytes, formatTime, normalizeDomain } from '../utils/firewall';
import { DomainLogo } from './DomainLogo';

interface UniqueDomainsViewProps {
  logs: TrafficLogEntry[];
  vpnEnabled: boolean;
  onMoveToWhitelist: (domain: string) => void;
  onMoveBackToBlacklist: (domain: string) => void;
  onBypassProcess: (processName: string) => void;
  onNavigate: (view: NavView) => void;
}

interface UniqueDomainRow {
  domain: string;
  ip: string;
  protocol: TrafficLogEntry['protocol'];
  port: number;
  category: TrafficCategory;
  processName: string;
  rowCount: number;
  requestTotal: number;
  bytesTotal: number;
  firstSeen: string;
  lastSeen: string;
  lastSeenMs: number;
  lastDecision: TrafficAction;
  bypassApp?: string;
}

type StatusFilter = 'all' | 'blocked' | 'allowed';
type SortMode = 'recent' | 'repeats' | 'alpha';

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

export function UniqueDomainsView({
  logs,
  vpnEnabled,
  onMoveToWhitelist,
  onMoveBackToBlacklist,
  onBypassProcess,
  onNavigate,
}: UniqueDomainsViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('blocked');
  const [categoryFilter, setCategoryFilter] = useState<'Tümü' | TrafficCategory>('Tümü');
  const [sortMode, setSortMode] = useState<SortMode>('repeats');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(100);

  const uniqueRows = useMemo<UniqueDomainRow[]>(() => {
    const map = new Map<string, UniqueDomainRow>();

    for (let i = 0; i < logs.length; i++) {
      const entry = logs[i];
      const key = normalizeDomain(entry.domain);
      const entryLastMs = Date.parse(entry.lastSeen) || 0;
      const entryFirstMs = Date.parse(entry.firstSeen) || 0;
      const existing = map.get(key);

      if (!existing) {
        map.set(key, {
          domain: entry.domain,
          ip: entry.ip,
          protocol: entry.protocol,
          port: entry.port,
          category: entry.category,
          processName: entry.processName,
          rowCount: 1,
          requestTotal: entry.requestCount,
          bytesTotal: entry.bytesAttempted,
          firstSeen: entry.firstSeen,
          lastSeen: entry.lastSeen,
          lastSeenMs: entryLastMs,
          lastDecision: entry.lastDecision,
          bypassApp: entry.bypassApp,
        });
        continue;
      }

      const existingFirstMs = Date.parse(existing.firstSeen) || 0;
      const isNewer = entryLastMs >= existing.lastSeenMs;

      existing.rowCount += 1;
      existing.requestTotal += entry.requestCount;
      existing.bytesTotal += entry.bytesAttempted;

      if (entryFirstMs > 0 && (existingFirstMs === 0 || entryFirstMs < existingFirstMs)) {
        existing.firstSeen = entry.firstSeen;
      }

      if (isNewer) {
        existing.ip = entry.ip;
        existing.protocol = entry.protocol;
        existing.port = entry.port;
        existing.processName = entry.processName;
        existing.lastSeen = entry.lastSeen;
        existing.lastSeenMs = entryLastMs;
        existing.lastDecision = entry.lastDecision;
        existing.bypassApp = entry.bypassApp;
      }
    }

    return Array.from(map.values());
  }, [logs]);

  const counts = useMemo(() => {
    let blocked = 0;
    for (let i = 0; i < uniqueRows.length; i++) {
      if (uniqueRows[i].lastDecision === 'blocked') blocked++;
    }
    return { all: uniqueRows.length, blocked, allowed: uniqueRows.length - blocked };
  }, [uniqueRows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = uniqueRows.filter((row) => {
      if (statusFilter === 'blocked' && row.lastDecision !== 'blocked') return false;
      if (statusFilter === 'allowed' && row.lastDecision !== 'allowed') return false;
      if (categoryFilter !== 'Tümü' && row.category !== categoryFilter) return false;
      if (q) {
        return (
          row.domain.toLowerCase().includes(q) ||
          row.ip.toLowerCase().includes(q) ||
          row.processName.toLowerCase().includes(q) ||
          row.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (sortMode === 'repeats') {
      list.sort((a, b) => b.requestTotal - a.requestTotal || b.lastSeenMs - a.lastSeenMs);
    } else if (sortMode === 'alpha') {
      list.sort((a, b) => a.domain.localeCompare(b.domain, 'tr'));
    } else {
      list.sort((a, b) => b.lastSeenMs - a.lastSeenMs);
    }
    return list;
  }, [uniqueRows, query, statusFilter, categoryFilter, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageItems = useMemo(
    () => filtered.slice(pageStart, pageStart + pageSize),
    [filtered, pageStart, pageSize]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Bu Ağa Gelen Farklı Alan Adları
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {logs.length.toLocaleString('tr-TR')} ham günlük satırı içinden{' '}
            {uniqueRows.length.toLocaleString('tr-TR')} benzersiz alan adı listeleniyor. Kara liste kayıtları silinmeden korunur.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('blacklist')}
          className="inline-flex items-center gap-1.5 self-start md:self-auto px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ham Kara Listeye Dön</span>
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center gap-3">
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
                placeholder="Farklı alan adı veya IP ara..."
                aria-label="Farklı alan adlarında ara"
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

            <select
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as SortMode);
                setPage(1);
              }}
              aria-label="Sıralama"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="repeats">En çok tekrarlanan</option>
              <option value="recent">En son görülen</option>
              <option value="alpha">Alfabetik (A–Z)</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {uniqueRows.length === 0
                ? 'Ağda henüz kayıtlı alan adı bulunmuyor'
                : 'Eşleşen farklı alan adı bulunamadı'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {uniqueRows.length === 0
                ? 'Trafik geldikçe bu ağa ulaşan tüm benzersiz alan adları burada otomatik özetlenir.'
                : 'Arama filtresini veya kategori seçimini değiştirmeyi deneyin.'}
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
                    <th className="px-4 py-3 text-right">Satır / İstek</th>
                    <th className="px-4 py-3 hidden lg:table-cell text-right">Toplam boyut</th>
                    <th className="px-4 py-3 hidden xl:table-cell text-right">Son görülme</th>
                    <th className="px-4 py-3">Durum</th>
                    <th className="px-5 py-3 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {pageItems.map((row) => {
                    const isBlocked = row.lastDecision === 'blocked';
                    return (
                      <tr
                        key={row.domain}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <DomainLogo domain={row.domain} category={row.category} />
                            <div className="min-w-0">
                              <div className="font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                                {row.domain}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onBypassProcess(row.processName)}
                                  title={`${row.processName} uygulamasını VPN dışında tut`}
                                  className="hover:text-sky-600 dark:hover:text-sky-400 hover:underline underline-offset-2 cursor-pointer"
                                >
                                  {row.processName}
                                </button>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{row.ip}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.category}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {row.rowCount.toLocaleString('tr-TR')} satır · {row.requestTotal.toLocaleString('tr-TR')} istek
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatBytes(row.bytesTotal)}
                        </td>
                        <td className="px-4 py-3 hidden xl:table-cell text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatTime(row.lastSeen)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              isBlocked
                                ? 'text-red-600 dark:text-red-400'
                                : row.bypassApp
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isBlocked
                              ? 'Engellendi'
                              : row.bypassApp
                                ? 'VPN dışı'
                                : 'İzin verildi'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {isBlocked ? (
                            <button
                              type="button"
                              onClick={() => onMoveToWhitelist(row.domain)}
                              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline-offset-4 hover:underline cursor-pointer"
                            >
                              Beyaz listeye taşı
                            </button>
                          ) : row.bypassApp ? (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              Uygulama istisnası
                            </span>
                          ) : vpnEnabled ? (
                            <button
                              type="button"
                              onClick={() => onMoveBackToBlacklist(row.domain)}
                              className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 underline-offset-4 hover:underline cursor-pointer"
                            >
                              Kara listeye al
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">VPN kapalı</span>
                          )}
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
                  {filtered.length.toLocaleString('tr-TR')} farklı alan adı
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
