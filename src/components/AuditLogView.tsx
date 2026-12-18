import { useMemo, useState } from 'react';
import { History, Search, Trash2 } from 'lucide-react';
import type { AuditActionType, AuditLogEntry } from '../types';
import { formatDateShort, formatTime } from '../utils/firewall';

interface AuditLogViewProps {
  entries: AuditLogEntry[];
  onClear: () => void;
}

const ACTION_LABELS: Record<AuditActionType, { label: string; tone: string }> = {
  whitelist_add: { label: 'Beyaz listeye eklendi', tone: 'text-emerald-600 dark:text-emerald-400' },
  whitelist_remove: { label: 'Beyaz listeden çıkarıldı', tone: 'text-red-600 dark:text-red-400' },
  whitelist_expire: { label: 'Süreli izin doldu', tone: 'text-amber-600 dark:text-amber-400' },
  whitelist_toggle: { label: 'Kural durumu değişti', tone: 'text-slate-700 dark:text-slate-300' },
  whitelist_clear: { label: 'Beyaz liste temizlendi', tone: 'text-red-600 dark:text-red-400' },
  app_bypass_on: { label: 'Uygulama VPN dışına alındı', tone: 'text-sky-600 dark:text-sky-400' },
  app_bypass_off: { label: 'Uygulama VPN kapsamına alındı', tone: 'text-slate-700 dark:text-slate-300' },
  app_delete: { label: 'Uygulama istisnası silindi', tone: 'text-red-600 dark:text-red-400' },
  lockdown_on: { label: 'Geçici tam kilit açıldı', tone: 'text-red-600 dark:text-red-400' },
  lockdown_off: { label: 'Geçici tam kilit kapatıldı', tone: 'text-emerald-600 dark:text-emerald-400' },
  vpn_on: { label: 'VPN açıldı', tone: 'text-emerald-600 dark:text-emerald-400' },
  vpn_off: { label: 'VPN kapatıldı', tone: 'text-amber-600 dark:text-amber-400' },
  backup_import: { label: 'Yedek geri yüklendi', tone: 'text-sky-600 dark:text-sky-400' },
};

type FilterKey = 'all' | 'whitelist' | 'apps' | 'system';

function matchesFilter(action: AuditActionType, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'whitelist') return action.startsWith('whitelist_');
  if (filter === 'apps') return action.startsWith('app_');
  return action.startsWith('lockdown_') || action.startsWith('vpn_') || action === 'backup_import';
}

export function AuditLogView({ entries, onClear }: AuditLogViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!matchesFilter(entry.action, filter)) return false;
      if (!q) return true;
      const meta = ACTION_LABELS[entry.action]?.label.toLowerCase() ?? '';
      return (
        entry.target.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q) ||
        meta.includes(q)
      );
    });
  }, [entries, query, filter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Karar Geçmişi
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Hangi iznin ne zaman verildiğini, süresinin dolduğunu, uygulamanın dışarı alındığını veya kilidin açıldığını izleyin.
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Geçmişi Temizle</span>
          </button>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-1 flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Hedef, gerekçe veya işlem ara..."
                aria-label="Karar geçmişinde ara"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as FilterKey)}
              aria-label="İşlem türü filtresi"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">Tüm kararlar</option>
              <option value="whitelist">Beyaz liste</option>
              <option value="apps">Uygulama istisnaları</option>
              <option value="system">VPN, kilit ve yedek</option>
            </select>
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {filtered.length.toLocaleString('tr-TR')} / {entries.length.toLocaleString('tr-TR')} kayıt
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <History className="w-8 h-8 mx-auto text-slate-400 mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {entries.length === 0 ? 'Henüz kaydedilmiş bir karar yok' : 'Aramanızla eşleşen kayıt bulunamadı'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Beyaz liste onayları, süreli izinler, uygulama istisnaları ve kilit işlemleri burada otomatik listelenir.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3">İşlem</th>
                  <th className="px-4 py-3">Hedef</th>
                  <th className="px-4 py-3 hidden md:table-cell">Gerekçe / Detay</th>
                  <th className="px-5 py-3 text-right">Zaman</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filtered.map((entry) => {
                  const meta = ACTION_LABELS[entry.action];
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-5 py-3 whitespace-nowrap">
                        <span className={`text-xs font-medium ${meta.tone}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-900 dark:text-slate-100 max-w-xs truncate">
                        {entry.target}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-xs text-slate-500 dark:text-slate-400 max-w-md">
                        {entry.detail}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateShort(entry.timestamp)} · {formatTime(entry.timestamp)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
