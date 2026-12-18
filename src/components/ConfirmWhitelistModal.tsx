import { useEffect, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';

export interface WhitelistConfirmOptions {
  includeSubdomains: boolean;
  durationMinutes: number | null;
  note: string;
}

interface ConfirmWhitelistModalProps {
  domain: string | null;
  defaultIncludeSubdomains: boolean;
  onCancel: () => void;
  onConfirm: (domain: string, options: WhitelistConfirmOptions) => void;
}

const DURATION_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Kalıcı' },
  { value: 15, label: '15 dk' },
  { value: 60, label: '1 saat' },
  { value: 1440, label: '24 saat' },
];

export function ConfirmWhitelistModal({
  domain,
  defaultIncludeSubdomains,
  onCancel,
  onConfirm,
}: ConfirmWhitelistModalProps) {
  const [includeSubdomains, setIncludeSubdomains] = useState(defaultIncludeSubdomains);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    setIncludeSubdomains(defaultIncludeSubdomains);
    setDurationMinutes(null);
    setNote('');
  }, [domain, defaultIncludeSubdomains]);

  useEffect(() => {
    if (!domain) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [domain, onCancel]);

  if (!domain) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-whitelist-title"
      aria-describedby="confirm-whitelist-desc"
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C26] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="confirm-whitelist-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Emin misiniz?
              </h2>
              <p
                id="confirm-whitelist-desc"
                className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400"
              >
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {includeSubdomains ? `*.${domain}` : domain}
                </span>{' '}
                alan adını kara listeden beyaz listeye taşımak üzeresiniz. Bu işlemden sonra bu adrese internet erişimi serbest olacaktır.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Kapat"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              İzin süresi
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1117]">
              {DURATION_OPTIONS.map((opt) => {
                const active = durationMinutes === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setDurationMinutes(opt.value)}
                    className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {durationMinutes !== null && (
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Süre dolduğunda kural otomatik olarak kaldırılır ve adres yeniden engellenir.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="whitelist-reason-note"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              İzin gerekçesi / not (isteğe bağlı)
            </label>
            <input
              id="whitelist-reason-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Örn. Banka doğrulaması için açıldı"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSubdomains}
              onChange={(e) => setIncludeSubdomains(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 focus:ring-emerald-500"
            />
            <span>Alt alan adlarını da dahil et (*.{domain})</span>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirm(domain, {
                includeSubdomains,
                durationMinutes,
                note: note.trim(),
              })
            }
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Evet, Beyaz Listeye Taşı
          </button>
        </div>
      </div>
    </div>
  );
}
