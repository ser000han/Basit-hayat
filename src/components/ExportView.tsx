import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { ExportFormatOption, FirewallSettings, SecurityAppException, WhitelistRule } from '../types';
import {
  downloadTextFile,
  generateKalkanFilterRules,
  generateNftablesConfig,
  generatePacScript,
  generateSplitTunnelCommands,
  generateTunnelConfig,
} from '../utils/firewall';

interface ExportViewProps {
  whitelist: WhitelistRule[];
  appExceptions: SecurityAppException[];
  settings: FirewallSettings;
  vpnEnabled: boolean;
}

const FORMATS: ExportFormatOption[] = [
  {
    id: 'pac',
    title: 'Otomatik Proxy (PAC)',
    filename: 'kalkan-proxy.pac',
    description: 'Standart ağ ayarlarında beyaz liste dışı tüm trafiği engelleyen bağımsız PAC yapılandırma dosyası.',
  },
  {
    id: 'kalkan_rules',
    title: 'Kalkan Filtre Kuralları',
    filename: 'kalkan-filtre-kurallar.txt',
    description: 'Kalkan VPN’in kendi bağımsız varsayılan engelleme ve beyaz liste izin kural biçimi.',
  },
  {
    id: 'nftables',
    title: 'Linux Güvenlik Duvarı',
    filename: 'kalkan-guvenlik-duvari.conf',
    description: 'Varsayılan policy drop uygulayan ve IPv6/DNS sızıntısını önleyen sistem güvenlik duvarı şablonu.',
  },
  {
    id: 'tunnel',
    title: 'Tünel Kill-Switch',
    filename: 'kalkan-tunel.conf',
    description: 'Tünel dışı tüm paketleri reddeden Kalkan VPN bağımsız tünel ve Kill-Switch yapılandırması.',
  },
  {
    id: 'split_tunnel',
    title: 'Uygulama Bypass',
    filename: 'kalkan-uygulama-bypass.txt',
    description: 'Seçtiğiniz herhangi bir uygulamayı VPN dışında tutmak için Kalkan VPN bağımsız istisna listesi.',
  },
];

export function ExportView({ whitelist, appExceptions, settings, vpnEnabled }: ExportViewProps) {
  const [selectedId, setSelectedId] = useState<ExportFormatOption['id']>('pac');
  const [copied, setCopied] = useState(false);

  const activeFormat = FORMATS.find((f) => f.id === selectedId) ?? FORMATS[0];

  const output = useMemo(() => {
    switch (selectedId) {
      case 'pac':
        return generatePacScript(whitelist, vpnEnabled);
      case 'kalkan_rules':
        return generateKalkanFilterRules(whitelist, settings);
      case 'nftables':
        return generateNftablesConfig(whitelist, settings);
      case 'tunnel':
        return generateTunnelConfig(whitelist, settings);
      case 'split_tunnel':
        return generateSplitTunnelCommands(appExceptions);
    }
  }, [selectedId, whitelist, appExceptions, settings, vpnEnabled]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = output;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    const mime =
      selectedId === 'pac'
        ? 'application/x-ns-proxy-autoconfig;charset=utf-8'
        : 'text/plain;charset=utf-8';
    downloadTextFile(activeFormat.filename, output, mime);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Kural Dışa Aktar
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
          Beyaz listenizdeki {whitelist.filter((w) => w.enabled).length} etkin kurala göre cihazınızda gerçek varsayılan engelleme uygulayabileceğiniz yapılandırma dosyalarını indirin.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {FORMATS.map((fmt) => {
          const active = fmt.id === selectedId;
          return (
            <button
              key={fmt.id}
              type="button"
              onClick={() => {
                setSelectedId(fmt.id);
                setCopied(false);
              }}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {fmt.title}
              </div>
              <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                {fmt.filename}
              </div>
            </button>
          );
        })}
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeFormat.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeFormat.description}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Kopyala</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>İndir</span>
            </button>
          </div>
        </div>

        <pre className="p-5 bg-slate-50 dark:bg-[#0B1117] text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto custom-scrollbar max-h-[460px]">
          {output}
        </pre>
      </section>
    </div>
  );
}
