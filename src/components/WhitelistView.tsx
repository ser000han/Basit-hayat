import { useMemo, useState } from 'react';
import { ArrowRight, Search, Trash2 } from 'lucide-react';
import type { NavView, WhitelistRule } from '../types';
import { formatDateShort, formatRemainingTime } from '../utils/firewall';
import { DomainLogo } from './DomainLogo';

interface WhitelistViewProps {
  whitelist: WhitelistRule[];
  lockdownMode: boolean;
  onToggleRule: (id: string) => void;
  onToggleSubdomains: (id: string) => void;
  onUpdateNote: (id: string, note: string) => void;
  onDeleteRule: (id: string) => void;
  onClearWhitelist: () => void;
  onNavigate: (view: NavView) => void;
}

export function WhitelistView({
  whitelist,
  lockdownMode,
  onToggleRule,
  onToggleSubdomains,
  onUpdateNote,
  onDeleteRule,
  onClearWhitelist,
  onNavigate,
}: WhitelistViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return whitelist;
    return whitelist.filter(
      (rule) =>
        rule.domain.toLowerCase().includes(q) ||
        rule.note.toLowerCase().includes(q)
    );
  }, [whitelist, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Beyaz Liste
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Kara listeden onaylayarak taşıdığınız alan adları burada yönetilir. Manuel yazmanıza gerek yoktur.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('blacklist')}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Kara Listeye Git</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Beyaz listede ara..."
              aria-label="Beyaz listede ara"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {whitelist.filter((w) => w.enabled).length} / {whitelist.length} kural etkin
              {lockdownMode ? ' · Tam kilit nedeniyle durduruldu' : ''}
            </span>
            {whitelist.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap cursor-pointer"
              >
                Tümünü sil
              </button>
            )}
            {confirmClear && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearWhitelist();
                    setConfirmClear(false);
                  }}
                  className="px-2.5 py-1 rounded text-xs font-semibold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                >
                  Sil
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1 rounded text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  İptal
                </button>
              </div>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {whitelist.length === 0
                ? 'Beyaz liste tamamen boş'
                : 'Aramanızla eşleşen kural yok'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
              {whitelist.length === 0
                ? 'Tam izolasyon modu etkin: tüm internet trafiği engelleniyor. İzin vermek istediğiniz alan adlarını Kara Liste ekranındaki "Beyaz listeye taşı" bağlantısıyla onaylayarak ekleyebilirsiniz.'
                : 'Farklı bir arama terimi deneyin.'}
            </p>
            {whitelist.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('blacklist')}
                className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <span>Kara Listeyi Aç</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3 w-16">Durum</th>
                  <th className="px-4 py-3">Alan adı</th>
                  <th className="px-4 py-3 hidden md:table-cell">Açıklama</th>
                  <th className="px-4 py-3 hidden sm:table-cell">Kapsam</th>
                  <th className="px-4 py-3 hidden lg:table-cell text-right">Eklenme</th>
                  <th className="px-5 py-3 text-right">Sil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filtered.map((rule) => (
                  <tr
                    key={rule.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                      !rule.enabled ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.enabled}
                        aria-label={`${rule.domain} kuralını ${rule.enabled ? 'kapat' : 'aç'}`}
                        onClick={() => onToggleRule(rule.id)}
                        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                          rule.enabled
                            ? 'bg-emerald-600'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
                            rule.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <DomainLogo domain={rule.domain} />
                        <div className="min-w-0">
                          <div className="font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                            {rule.includeSubdomains ? `*.${rule.domain}` : rule.domain}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                            <span>
                              {rule.source === 'blacklist_move'
                                ? 'Kara listeden taşındı'
                                : rule.source === 'import'
                                  ? 'Yedekten yüklendi'
                                  : 'Önceki kural'}
                            </span>
                            {rule.expiresAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-600 dark:text-amber-400 tabular-nums">
                                  {formatRemainingTime(rule.expiresAt)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-xs text-slate-600 dark:text-slate-400">
                      {editingId === rule.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingNote}
                            onChange={(e) => setEditingNote(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                onUpdateNote(rule.id, editingNote.trim());
                                setEditingId(null);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0B1117] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateNote(rule.id, editingNote.trim());
                              setEditingId(null);
                            }}
                            className="text-xs font-medium text-emerald-600 dark:text-emerald-400 cursor-pointer"
                          >
                            Kaydet
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(rule.id);
                            setEditingNote(rule.note);
                          }}
                          className="text-left hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {rule.note || <span className="italic text-slate-400">Not ekle...</span>}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleSubdomains(rule.id)}
                        className="text-xs text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-4 hover:underline cursor-pointer"
                      >
                        {rule.includeSubdomains ? 'Alt alanlar dahil' : 'Tam eşleşme'}
                      </button>
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateShort(rule.addedAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRule(rule.id)}
                        aria-label={`${rule.domain} kuralını kaldır`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
