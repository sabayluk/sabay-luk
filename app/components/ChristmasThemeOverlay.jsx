'use client';

import React from 'react';

export function isChristmasTheme(settings) {
  if (!settings) return false;
  return settings.themePreset === 'christmas';
}

export function shouldShowChristmasOverlay(settings, target = 'storefront') {
  if (!isChristmasTheme(settings)) return false;
  const scope = settings?.themeEffectScope || 'both';
  if (scope === 'both') return true;
  return scope === target;
}

const FLOATING_ITEMS = [
  { id: 1, icon: '🎅', left: '4%', size: 'text-xl sm:text-2xl', duration: '15s', delay: '0s', type: 'fall', opacity: 'opacity-85' },
  { id: 2, icon: '🎁', left: '11%', size: 'text-lg sm:text-xl', duration: '13s', delay: '2.2s', type: 'fall', opacity: 'opacity-80' },
  { id: 3, icon: '❄️', left: '18%', size: 'text-sm sm:text-base', duration: '11s', delay: '0.8s', type: 'fall', opacity: 'opacity-70' },
  { id: 4, icon: '⛄', left: '26%', size: 'text-xl sm:text-2xl', duration: '17s', delay: '4.1s', type: 'fall', opacity: 'opacity-80' },
  { id: 5, icon: '🎁', left: '34%', size: 'text-base sm:text-lg', duration: '14s', delay: '1.5s', type: 'fall', opacity: 'opacity-75' },
  { id: 6, icon: '✨', left: '42%', size: 'text-sm', duration: '10s', delay: '3.4s', type: 'fall', opacity: 'opacity-70' },
  { id: 7, icon: '🎄', left: '50%', size: 'text-lg sm:text-xl', duration: '16s', delay: '5.5s', type: 'fall', opacity: 'opacity-75' },
  { id: 8, icon: '🎅', left: '58%', size: 'text-xl sm:text-2xl', duration: '14.5s', delay: '2.8s', type: 'fall', opacity: 'opacity-85' },
  { id: 9, icon: '❄️', left: '66%', size: 'text-base', duration: '12s', delay: '0.4s', type: 'fall', opacity: 'opacity-75' },
  { id: 10, icon: '🎀', left: '73%', size: 'text-base sm:text-lg', duration: '13.5s', delay: '6.2s', type: 'fall', opacity: 'opacity-75' },
  { id: 11, icon: '🎁', left: '81%', size: 'text-lg sm:text-xl', duration: '15.5s', delay: '1.9s', type: 'fall', opacity: 'opacity-80' },
  { id: 12, icon: '⛄', left: '89%', size: 'text-lg sm:text-xl', duration: '16.5s', delay: '4.8s', type: 'fall', opacity: 'opacity-80' },
  { id: 13, icon: '❄️', left: '95%', size: 'text-sm sm:text-base', duration: '11.5s', delay: '3.1s', type: 'fall', opacity: 'opacity-70' },
];

export default function ChristmasThemeOverlay({ contained = false }) {
  const wrapperClass = contained
    ? 'pointer-events-none absolute inset-0 overflow-hidden z-20 select-none'
    : 'pointer-events-none fixed inset-0 overflow-hidden z-[9990] select-none';

  return (
    <div className={wrapperClass} aria-hidden="true">
      {/* Subtle festive shimmer top border */}
      {!contained && (
        <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-red-600 via-emerald-500 to-amber-400 opacity-90 shadow-[0_0_12px_rgba(220,38,38,0.5)]" />
      )}

      {/* Falling & swaying cute Christmas dolls, gifts & snowflakes (lighter on mobile to prevent GPU lag) */}
      <div className="hidden md:block">
      {FLOATING_ITEMS.map((item) => (
        <span
          key={item.id}
          style={{
            left: item.left,
            animationDuration: item.duration,
            animationDelay: item.delay,
          }}
          className={`christmas-fall-item absolute -top-10 ${item.size} ${item.opacity} drop-shadow-[0_4px_8px_rgba(0,0,0,0.18)]`}
        >
          {item.icon}
        </span>
      ))}

      {/* Cute Santa + Gift Sleigh gliding gently across */}
      <div
        className="christmas-glide-item absolute top-16 sm:top-20 -left-28 flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 backdrop-blur-md border border-red-200/80 shadow-lg text-xs font-black text-red-700"
      >
        <span className="text-base sm:text-lg">🛷</span>
        <span className="text-base sm:text-lg">🎅</span>
        <span className="text-sm sm:text-base">🎁</span>
        <span className="hidden sm:inline text-[10px] tracking-wide text-emerald-700">Merry Christmas</span>
      </div>
      </div>
    </div>
  );
}
