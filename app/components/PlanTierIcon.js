'use client';

/**
 * Tier visual metadata & custom crisp SVG emblems matching each Sabay Luk service plan rank.
 */
export const PLAN_TIER_THEMES = {
  FREE: {
    key: 'FREE',
    label: 'Free Plan',
    khTitle: 'កញ្ចប់ Free',
    rankName: 'ឥតគិតថ្លៃ',
    badgeBg: 'from-slate-600 via-slate-500 to-slate-700',
    cardGlow: 'from-slate-500/15 via-slate-800/40 to-slate-950/90',
    cardBorder: 'border-slate-700/80 hover:border-slate-500/70',
    pillBg: 'bg-slate-800/90 border-slate-600/50 text-slate-200',
    accentText: 'text-slate-300',
    ambientColor: 'bg-slate-400',
    ctaBg: 'bg-slate-700/80 hover:bg-slate-600 text-white border-slate-500/40',
    ctaText: 'ដំឡើង ⚡',
    shortPrice: '$0/Free'
  },
  STARTER: {
    key: 'STARTER',
    label: 'Starter',
    khTitle: 'កញ្ចប់ Starter',
    rankName: 'ចាប់ផ្ដើម',
    badgeBg: 'from-emerald-400 via-emerald-500 to-teal-600',
    cardGlow: 'from-emerald-500/20 via-slate-900/90 to-slate-950',
    cardBorder: 'border-emerald-500/40 hover:border-emerald-400/70',
    pillBg: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
    accentText: 'text-emerald-300',
    ambientColor: 'bg-emerald-400',
    ctaBg: 'bg-emerald-500/25 hover:bg-emerald-500 text-emerald-200 hover:text-white border-emerald-400/40',
    ctaText: 'ដំឡើង ↗',
    shortPrice: '$1/ខែ'
  },
  BASIC: {
    key: 'BASIC',
    label: 'Basic',
    khTitle: 'កញ្ចប់ Basic',
    rankName: 'ស្តង់ដារ',
    badgeBg: 'from-sky-400 via-blue-500 to-indigo-600',
    cardGlow: 'from-sky-500/20 via-slate-900/90 to-slate-950',
    cardBorder: 'border-sky-500/40 hover:border-sky-400/70',
    pillBg: 'bg-sky-500/15 border-sky-400/40 text-sky-300',
    accentText: 'text-sky-300',
    ambientColor: 'bg-sky-400',
    ctaBg: 'bg-sky-500/25 hover:bg-sky-500 text-sky-200 hover:text-white border-sky-400/40',
    ctaText: 'ដំឡើង ↗',
    shortPrice: '$2/ខែ'
  },
  PRO: {
    key: 'PRO',
    label: 'Pro',
    khTitle: 'កញ្ចប់ Pro',
    rankName: 'វិជ្ជាជីវៈ',
    badgeBg: 'from-violet-400 via-purple-500 to-indigo-600',
    cardGlow: 'from-violet-500/20 via-slate-900/90 to-slate-950',
    cardBorder: 'border-violet-500/45 hover:border-violet-400/75',
    pillBg: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
    accentText: 'text-violet-300',
    ambientColor: 'bg-violet-400',
    ctaBg: 'bg-violet-500/25 hover:bg-violet-500 text-violet-200 hover:text-white border-violet-400/45',
    ctaText: 'ដំឡើង ↗',
    shortPrice: '$3/ខែ'
  },
  BUSINESS: {
    key: 'BUSINESS',
    label: 'Business',
    khTitle: 'កញ្ចប់ Business',
    rankName: 'អាជីវកម្ម',
    badgeBg: 'from-amber-400 via-orange-500 to-rose-500',
    cardGlow: 'from-orange-500/20 via-slate-900/90 to-slate-950',
    cardBorder: 'border-orange-500/45 hover:border-orange-400/80',
    pillBg: 'bg-orange-500/20 border-orange-400/45 text-orange-200',
    accentText: 'text-orange-300',
    ambientColor: 'bg-orange-400',
    ctaBg: 'bg-orange-500/25 hover:bg-orange-500 text-orange-200 hover:text-white border-orange-400/45',
    ctaText: 'ដំឡើង ↗',
    shortPrice: '$5/ខែ'
  },
  PREMIUM: {
    key: 'PREMIUM',
    label: 'Premium',
    khTitle: 'កញ្ចប់ Premium',
    rankName: 'ពេជ្រ (Diamond)',
    badgeBg: 'from-cyan-400 via-blue-500 to-fuchsia-500',
    cardGlow: 'from-cyan-500/20 via-fuchsia-950/30 to-slate-950',
    cardBorder: 'border-cyan-400/50 hover:border-cyan-300/80',
    pillBg: 'bg-cyan-500/20 border-cyan-300/50 text-cyan-200',
    accentText: 'text-cyan-300',
    ambientColor: 'bg-cyan-400',
    ctaBg: 'bg-cyan-500/25 hover:bg-cyan-500 text-cyan-200 hover:text-white border-cyan-300/50',
    ctaText: 'ដំឡើង ↗',
    shortPrice: '$7/ខែ'
  },
  ENTERPRISE: {
    key: 'ENTERPRISE',
    label: 'Enterprise',
    khTitle: 'កញ្ចប់ Enterprise',
    rankName: 'មហា VIP',
    badgeBg: 'from-amber-300 via-yellow-400 to-orange-500',
    cardGlow: 'from-amber-400/20 via-yellow-950/25 to-slate-950',
    cardBorder: 'border-amber-400/55 hover:border-amber-300/85',
    pillBg: 'bg-amber-400/20 border-amber-300/55 text-amber-200',
    accentText: 'text-amber-300',
    ambientColor: 'bg-amber-400',
    ctaBg: 'bg-amber-400/20 hover:bg-amber-400 text-amber-200 hover:text-slate-950 border-amber-300/50',
    ctaText: 'VIP ↗',
    shortPrice: '$10/ខែ'
  }
};

export const getPlanTierTheme = (planKey) => {
  const normalized = String(planKey || 'FREE').toUpperCase();
  return PLAN_TIER_THEMES[normalized] || PLAN_TIER_THEMES.FREE;
};

/**
 * Renders a crisp vector icon inside a tiered metallic/gradient badge matching plan prestige.
 */
export default function PlanTierIcon({ planKey = 'FREE', size = 'md' }) {
  const theme = getPlanTierTheme(planKey);
  const key = theme.key;

  const boxSize = size === 'sm' ? 'w-7 h-7 rounded-lg' : size === 'lg' ? 'w-10 h-10 rounded-2xl' : 'w-8 h-8 rounded-xl';
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  const renderGlyph = () => {
    switch (key) {
      case 'ENTERPRISE':
        // Royal Crown VIP
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={`${iconSize} text-slate-950 drop-shadow-xs`}>
            <path d="M3 18h18v2H3v-2zm0-2l-1-9 5.5 4.2L12 4l4.5 7.2L22 7l-1 9H3zm9-6.5a1.25 1.25 0 100 2.5 1.25 1.25 0 000-2.5z" />
          </svg>
        );
      case 'PREMIUM':
        // Faceted Diamond Gem
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={`${iconSize} text-white drop-shadow-xs`}>
            <path d="M6 3h12l4 6-10 12L2 9l4-6z" fill="currentColor" fillOpacity="0.22" />
            <path d="M2 9h20M12 21L8.5 9 11 3M12 21l3.5-12L13 3" />
          </svg>
        );
      case 'BUSINESS':
        // Prestige Flame / Trophy Shield
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={`${iconSize} text-white drop-shadow-xs`}>
            <path d="M13.5 2.3c.3 2.5-.9 4.5-2.6 5.9-1.2 1-1.7 2.2-1.2 3.5.3.7.9 1.3 1.7 1.5-.3-1.4.4-2.8 1.7-3.6.2 1.6 1.2 2.7 2.4 3.8 1.5 1.3 2.5 2.7 2.5 4.8 0 2.9-2.5 4.8-6 4.8s-6-2-6-5.2c0-2.8 1.7-4.8 3.6-6.9 1.7-1.9 3.6-4 3.9-8.6z" />
          </svg>
        );
      case 'PRO':
        // High-Speed Rocket
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${iconSize} text-white drop-shadow-xs`}>
            <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" fill="currentColor" fillOpacity="0.3" />
            <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" fill="currentColor" fillOpacity="0.2" />
            <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
          </svg>
        );
      case 'BASIC':
        // High-Voltage Lightning Bolt
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={`${iconSize} text-white drop-shadow-xs`}>
            <path d="M13 2L4.5 13.5h6.2L9.5 22l10-12h-6.2L13 2z" />
          </svg>
        );
      case 'STARTER':
        // Fresh Sprout / Leaf Spark
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${iconSize} text-white drop-shadow-xs`}>
            <path d="M12 20v-8" />
            <path d="M12 12c0-4.4 3.6-8 8-8 0 4.4-3.6 8-8 8z" fill="currentColor" fillOpacity="0.28" />
            <path d="M12 15c0-3.3-2.7-6-6-6 0 3.3 2.7 6 6 6z" fill="currentColor" fillOpacity="0.22" />
            <path d="M8 20h8" />
          </svg>
        );
      case 'FREE':
      default:
        // Gift Starter Package
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={`${iconSize} text-white`}>
            <rect x="3" y="8" width="18" height="4" rx="1" fill="currentColor" fillOpacity="0.2" />
            <path d="M12 8v13M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7M7.5 8a2.5 2.5 0 010-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 010 5" />
          </svg>
        );
    }
  };

  return (
    <span className={`${boxSize} bg-gradient-to-br ${theme.badgeBg} flex items-center justify-center shrink-0 shadow-md ring-1 ring-white/25 relative overflow-hidden`}>
      <span className="absolute inset-0 bg-gradient-to-tr from-black/15 via-transparent to-white/25 pointer-events-none" />
      {renderGlyph()}
    </span>
  );
}
