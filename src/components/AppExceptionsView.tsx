import { useMemo, useState, type FormEvent } from 'react';
import { ArrowUpRight, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import type { NavView, SecurityAppException } from '../types';

interface AppExceptionsViewProps {
  apps: SecurityAppException[];
  vpnEnabled: boolean;
  lockdownMode?: boolean;
  onToggleApp: (id: string) => void;
  onEnableSecurityPreset: () => void;
  onDisableAll: () => void;
  onAddCustomApp: (app: {
    name: string;
    executable: string;
    category: SecurityAppException['category'];
    domains: string[];
    note: string;
  }) => { ok: boolean; error?: string };
  onDeleteApp: (id: string) => void;
  onNavigate: (view: NavView) => void;
}

const APP_CATEGORIES: SecurityAppException['category'][] = [
  'Özel',
  'Tarayıcı',
  'Geliştirici',
  'İletişim',
  'Medya / Oyun',
  'Bankacılık / İş',
  'Antivirüs',
  'Güvenlik Duvarı',
  'Sistem Güvenliği',
];

const SECURITY_CATEGORIES = new Set<SecurityAppException['category']>([
  'Antivirüs',
  'Güvenlik Duvarı',
  'Sistem Güvenliği',
]);

export function AppExceptionsView({
  apps,
  vpnEnabled,
  lockdownMode,
  onToggleApp,
  onEnableSecurityPreset,
  onDisableAll,
  onAddCustomApp,
  onDeleteApp,
  onNavigate,
}: AppExceptionsViewProps) {
  const [nameInput, setNameInput] = useState('');
  const [exeInput, setExeInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<SecurityAppException['category']>('Özel');
  const [domainsInput, setDomainsInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'Tümü' | SecurityAppException['category']>('Tümü');

  const activeCount = apps.filter((a) => a.enabled).length;
  const securityApps = apps.filter((a) => SECURITY_CATEGORIES.has(a.category));
  const allSecurityEnabled = securityApps.length > 0 && securityApps.every((a) => a.enabled);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (filterCategory !== 'Tümü' && app.category !== filterCategory) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.executable.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        app.domains.some((d) => d.toLowerCase().includes(q)) ||
        app.note.toLowerCase().includes(q)
      );
    });
  }, [apps, query, filterCategory]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const name = nameInput.trim();
    const executable = exeInput.trim();
    if (!name || !executable) {
      setFormError('Lütfen uygulama adı ve çalıştırılabilir dosya/süreç adını girin.');
      return;
    }
    const domains = domainsInput
      .split(/[\s,;]+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    const res = onAddCustomApp({
      name,
      executable,
      category: categoryInput,
      domains,
      note: noteInput.trim(),
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Uygulama eklenemedi.');
      return;
    }
    setFormError(null);
    setNameInput('');
    setExeInput('');
    setDomainsInput('');
    setNoteInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Uygulama İstisnaları (VPN Dışında Tut)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            İstediğiniz herhangi bir uygulamayı (antivirüs, tarayıcı, geliştirici aracı, mesajlaşma, oyun veya özel süreç) VPN tünelinin dışında tutarak doğrudan internete çıkarabilirsiniz.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {securityApps.length > 0 && !allSecurityEnabled && (
            <button
              type="button"
              onClick={onEnableSecurityPreset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Güvenlik uygulamalarını VPN dışında tut</span>
            </button>
          )}
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onDisableAll}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tüm istisnaları kapat
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('export')}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Sistem komutları</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
          Herhangi bir uygulamayı VPN dışına al
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label htmlFor="app-name-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Uygulama adı
              </label>
              <input
                id="app-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Örn. Uygulama Adı"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="app-exe-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Dosya / süreç adı
              </label>
              <input
                id="app-exe-input"
                type="text"
                value={exeInput}
                onChange={(e) => {
                  setExeInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="ornek.exe veya surec-adi"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="app-cat-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Kategori
              </label>
              <select
                id="app-cat-select"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value as SecurityAppException['category'])}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                {APP_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="app-domains-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Alan adları (ops.)
              </label>
              <input
                id="app-domains-input"
                type="text"
                value={domainsInput}
                onChange={(e) => setDomainsInput(e.target.value)}
                placeholder="ornek.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>VPN Dışına Al</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Açıklama notu (isteğe bağlı)"
              aria-label="Açıklama notu"
              className="flex-1 max-w-md px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}
          </div>
        </form>
      </section>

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
                placeholder="Uygulama veya süreç ara..."
                aria-label="Uygulama istisnalarında ara"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as 'Tümü' | SecurityAppException['category'])}
              aria-label="Kategori filtresi"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="Tümü">Tümü</option>
              {APP_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {activeCount} / {apps.length} uygulama VPN dışında
            {lockdownMode ? ' · Tam kilit nedeniyle durduruldu' : !vpnEnabled ? ' · VPN kapalı' : ''}
          </div>
        </div>

        {filteredApps.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {apps.length === 0 ? 'Henüz VPN dışında tutulan uygulama yok' : 'Eşleşen uygulama bulunamadı'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {apps.length === 0
                ? 'Yukarıdaki formdan herhangi bir uygulamayı ekleyebilir veya Kara Liste satırındaki süreç adına tıklayarak doğrudan istisna oluşturabilirsiniz.'
                : 'Arama filtresini değiştirin veya yukarıdan yeni bir uygulama ekleyin.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredApps.map((app) => (
              <div
                key={app.id}
                className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={app.enabled}
                    aria-label={`${app.name} uygulamasını VPN dışında tut`}
                    onClick={() => onToggleApp(app.id)}
                    className={`mt-0.5 relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      app.enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform mt-0.5 ${
                        app.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {app.name}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {app.executable}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {app.category}
                      </span>
                    </div>
                    {app.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {app.note}
                      </p>
                    )}
                    {app.domains.length > 0 && (
                      <p className="text-xs font-mono text-slate-400 dark:text-slate-500 mt-1 truncate">
                        {app.domains.join(', ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`hidden sm:inline text-xs font-medium whitespace-nowrap ${
                      app.enabled
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {app.enabled ? 'VPN dışında' : 'Engelleniyor'}
                  </span>
                  {app.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteApp(app.id)}
                      aria-label={`${app.name} istisnasını sil`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
