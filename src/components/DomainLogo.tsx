import { memo } from 'react';
import { Globe, Server } from 'lucide-react';
import type { TrafficCategory } from '../types';
import { isIpAddress, normalizeDomain } from '../utils/firewall';

interface DomainLogoProps {
  domain: string;
  category?: TrafficCategory;
}

const MONOGRAM_PALETTE = [
  'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  'bg-blue-500/12 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  'bg-amber-500/12 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300',
];

function getPaletteClass(domain: string): string {
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
  }
  return MONOGRAM_PALETTE[hash % MONOGRAM_PALETTE.length];
}

function getFallbackLetter(domain: string): string {
  const parts = domain.split('.').filter((p) => p && !['www', 'api', 'cdn', 's', 'm', 'static'].includes(p));
  const candidate = parts.length >= 2 ? parts[parts.length - 2] : parts[0] ?? domain;
  return (candidate[0] ?? '?').toUpperCase();
}

function matchBrandIcon(domain: string) {
  const d = normalizeDomain(domain);

  if (d.includes('gmail.com')) {
    return {
      bg: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700',
      label: 'Gmail',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path d="M3 6.5V18a1 1 0 0 0 1 1h2.5v-7.5L12 15.5l5.5-4V19H20a1 1 0 0 0 1-1V6.5L12 13 3 6.5Z" fill="#EA4335" />
          <path d="M3 6.5 4.8 5.2 12 10.6l7.2-5.4L21 6.5 12 13 3 6.5Z" fill="#C5221F" />
        </svg>
      ),
    };
  }

  if (d.includes('youtube.com') || d.includes('youtu.be')) {
    return {
      bg: 'bg-[#FF0000]',
      label: 'YouTube',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path d="M10 8.5v7l6-3.5-6-3.5Z" fill="#FFFFFF" />
        </svg>
      ),
    };
  }

  if (d.includes('google.') || d.includes('googleapis.com') || d.includes('gstatic.com') || d.includes('googlesyndication.com') || d.includes('doubleclick.net')) {
    return {
      bg: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700',
      label: 'Google',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path d="M21.3 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h5.2c-.2 1.2-.9 2.2-1.9 2.8v2.3h3.1c1.8-1.7 2.9-4.1 2.9-6.8Z" fill="#4285F4" />
          <path d="M12 21.7c2.6 0 4.8-.9 6.4-2.3l-3.1-2.3c-.9.6-2 .9-3.3.9-2.5 0-4.7-1.7-5.4-4H3.4v2.4C5 19.6 8.3 21.7 12 21.7Z" fill="#34A853" />
          <path d="M6.6 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.6H3.4C2.7 9 2.3 10.4 2.3 12s.4 3 1.1 4.4L6.6 14Z" fill="#FBBC05" />
          <path d="M12 6c1.4 0 2.7.5 3.7 1.4l2.8-2.8C16.8 3.1 14.6 2.3 12 2.3c-3.7 0-7 2.1-8.6 5.3L6.6 10c.7-2.3 2.9-4 5.4-4Z" fill="#EA4335" />
        </svg>
      ),
    };
  }

  if (d.includes('microsoft.com') || d.includes('msn.com') || d.includes('windows.')) {
    return {
      bg: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700',
      label: 'Microsoft',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
          <rect x="3" y="3" width="8.5" height="8.5" fill="#F25022" />
          <rect x="12.5" y="3" width="8.5" height="8.5" fill="#7FBA00" />
          <rect x="3" y="12.5" width="8.5" height="8.5" fill="#00A4EF" />
          <rect x="12.5" y="12.5" width="8.5" height="8.5" fill="#FFB900" />
        </svg>
      ),
    };
  }

  if (d.includes('instagram.com')) {
    return {
      bg: 'bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF]',
      label: 'Instagram',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="#FFFFFF" strokeWidth="2" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="4.5" />
          <circle cx="12" cy="12" r="3.6" />
          <circle cx="17" cy="7" r="1" fill="#FFFFFF" stroke="none" />
        </svg>
      ),
    };
  }

  if (d.includes('facebook.com') || d.includes('fbcdn.net')) {
    return {
      bg: 'bg-[#1877F2]',
      label: 'Facebook',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path d="M13.6 20v-7.2h2.4l.4-2.8h-2.8V8.2c0-.8.2-1.4 1.4-1.4h1.5V4.3c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2H8.2v2.8h2.4V20h3Z" fill="#FFFFFF" />
        </svg>
      ),
    };
  }

  if (d.includes('tiktok.com')) {
    return {
      bg: 'bg-[#0F0F0F] border border-slate-700/60',
      label: 'TikTok',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path d="M14.5 4v9.6a2.6 2.6 0 1 1-2-2.5V8.6a5.1 5.1 0 1 0 4.5 5V9.1c1 .7 2.2 1.1 3.5 1.1V7.7c-2 0-3.5-1.5-3.5-3.7h-2.5Z" fill="#FFFFFF" />
        </svg>
      ),
    };
  }

  if (d === 'x.com' || d.endsWith('.x.com') || d.includes('twitter.com')) {
    return {
      bg: 'bg-[#0A0A0A] border border-slate-700/60',
      label: 'X',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
          <path d="M17.5 4h2.8l-6.1 7 7.2 9h-5.6l-4.4-5.7L6.3 20H3.5l6.5-7.4L3.2 4H9l4 5.2L17.5 4Zm-1 14.3h1.5L8.2 5.6H6.5l10 12.7Z" fill="#FFFFFF" />
        </svg>
      ),
    };
  }

  if (d.includes('github.com')) {
    return {
      bg: 'bg-[#24292F] border border-slate-700/60',
      label: 'GitHub',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path
            fill="#FFFFFF"
            d="M12 2.5a9.5 9.5 0 0 0-3 18.5c.5.1.6-.2.6-.5v-1.7c-2.6.6-3.2-1.2-3.2-1.2-.4-1.1-1-1.4-1-1.4-.9-.6.1-.6.1-.6.9.1 1.4 1 1.4 1 .8 1.5 2.2 1 2.8.8.1-.6.3-1 .6-1.3-2.1-.2-4.3-1-4.3-4.6 0-1 .4-1.9 1-2.5-.1-.3-.4-1.2.1-2.5 0 0 .8-.3 2.6 1a9 9 0 0 1 4.8 0c1.8-1.3 2.6-1 2.6-1 .5 1.3.2 2.2.1 2.5.6.6 1 1.5 1 2.5 0 3.6-2.2 4.4-4.3 4.6.3.3.6.9.6 1.8v2.6c0 .3.2.6.7.5A9.5 9.5 0 0 0 12 2.5Z"
          />
        </svg>
      ),
    };
  }

  if (d.includes('icloud.com') || d.includes('apple.com')) {
    return {
      bg: 'bg-slate-900 dark:bg-slate-200',
      label: 'Apple',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 text-white dark:text-slate-900" fill="currentColor" aria-hidden="true">
          <path d="M16.4 12.6c0-2 1.6-3 1.7-3.1-.9-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2.1 2.5 2 .9 0 1.3-.6 2.5-.6s1.5.6 2.6.6c1.1 0 1.7-1 2.4-2 .8-1.1 1.1-2.2 1.1-2.2 0-.1-2-.8-2-3.1Zm-2-5.9c.6-.7.9-1.7.8-2.7-.8 0-1.8.6-2.4 1.3-.5.6-1 1.6-.8 2.6.9.1 1.8-.5 2.4-1.2Z" />
        </svg>
      ),
    };
  }

  if (d.includes('spotify.com')) {
    return {
      bg: 'bg-[#1DB954]',
      label: 'Spotify',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
          <path d="M6.5 9.2c3.8-1 7.8-.7 11.2 1" />
          <path d="M7.5 12.6c3-.8 6.3-.6 9 .9" />
          <path d="M8.5 15.8c2.3-.5 4.8-.4 7 .7" />
        </svg>
      ),
    };
  }

  if (d.includes('turkiye.gov.tr') || d.includes('e-devlet.gov.tr')) {
    return {
      bg: 'bg-[#C8102E]',
      label: 'e-Devlet',
      svg: (
        <span className="text-[11px] font-bold text-white leading-none">e</span>
      ),
    };
  }

  if (d.includes('npmjs.org')) {
    return {
      bg: 'bg-[#CB3837]',
      label: 'npm',
      svg: (
        <span className="text-[9px] font-mono font-bold text-white leading-none tracking-tighter">npm</span>
      ),
    };
  }

  if (d.includes('openai.com')) {
    return {
      bg: 'bg-[#10A37F]',
      label: 'OpenAI',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="5" />
          <path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M17.7 6.3l-2.1 2.1M8.4 15.6l-2.1 2.1" />
        </svg>
      ),
    };
  }

  if (d.includes('amazon-adsystem.com') || d.includes('amazon.com')) {
    return {
      bg: 'bg-[#232F3E]',
      label: 'Amazon',
      svg: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <text x="12" y="13.5" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700" fontFamily="sans-serif">a</text>
          <path d="M6 16.5c3.5 2.2 8.5 2.2 12 0" fill="none" stroke="#FF9900" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ),
    };
  }

  if (d.includes('sentry')) {
    return {
      bg: 'bg-[#362D59]',
      label: 'Sentry',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5 5 18h4l3-6 3 6h4L12 5Z" />
        </svg>
      ),
    };
  }

  if (d.includes('hotjar.com')) {
    return {
      bg: 'bg-[#FD3A5C]',
      label: 'Hotjar',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="#FFFFFF" aria-hidden="true">
          <path d="M13 4c2.8 2.2 4 4.8 4 7.3a5 5 0 1 1-10 0c0-1.9.9-3.6 2.3-4.9-.2 1.2.4 2.3 1.4 2.7-.2-2 .7-3.8 2.3-5.1Z" />
        </svg>
      ),
    };
  }

  if (d.includes('taboola.com')) {
    return {
      bg: 'bg-[#1D4ED8]',
      label: 'Taboola',
      svg: (
        <span className="text-[11px] font-bold text-white leading-none">T</span>
      ),
    };
  }

  if (d.includes('netflix.com')) {
    return {
      bg: 'bg-[#141414] border border-slate-700/60',
      label: 'Netflix',
      svg: (
        <span className="text-[12px] font-bold text-[#E50914] leading-none">N</span>
      ),
    };
  }

  if (d.includes('linkedin.com')) {
    return {
      bg: 'bg-[#0A66C2]',
      label: 'LinkedIn',
      svg: (
        <span className="text-[10px] font-bold text-white leading-none">in</span>
      ),
    };
  }

  if (d.includes('reddit.com')) {
    return {
      bg: 'bg-[#FF4500]',
      label: 'Reddit',
      svg: (
        <span className="text-[11px] font-bold text-white leading-none">r/</span>
      ),
    };
  }

  if (d.includes('whatsapp.com')) {
    return {
      bg: 'bg-[#25D366]',
      label: 'WhatsApp',
      svg: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="#FFFFFF" strokeWidth="2" aria-hidden="true">
          <path d="M5 19l1.2-3.7A7 7 0 1 1 8.8 18L5 19Z" />
        </svg>
      ),
    };
  }

  if (d.includes('discord.com')) {
    return {
      bg: 'bg-[#5865F2]',
      label: 'Discord',
      svg: (
        <span className="text-[11px] font-bold text-white leading-none">D</span>
      ),
    };
  }

  return null;
}

export const DomainLogo = memo(function DomainLogo({ domain, category }: DomainLogoProps) {
  const brand = matchBrandIcon(domain);
  if (brand) {
    return (
      <div
        className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center ${brand.bg}`}
        title={brand.label}
        aria-hidden="true"
      >
        {brand.svg}
      </div>
    );
  }

  if (isIpAddress(domain) || category === 'Doğrudan IP') {
    return (
      <div
        className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
        title="Doğrudan IP"
        aria-hidden="true"
      >
        <Server className="w-4 h-4" strokeWidth={1.8} />
      </div>
    );
  }

  const palette = getPaletteClass(domain);
  const letter = getFallbackLetter(domain);

  return (
    <div
      className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-xs font-semibold ${palette}`}
      aria-hidden="true"
    >
      {letter === '?' ? <Globe className="w-4 h-4" strokeWidth={1.8} /> : letter}
    </div>
  );
});
