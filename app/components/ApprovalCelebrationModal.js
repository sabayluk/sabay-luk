'use client';

import PlanTierIcon, { getPlanTierTheme } from './PlanTierIcon';

const PETAL_ITEMS = [
  { emoji: '🌸', left: '5%', delay: '0s', duration: '5.5s', size: 'text-2xl' },
  { emoji: '🌺', left: '12%', delay: '0.8s', duration: '6.2s', size: 'text-xl' },
  { emoji: '✨', left: '19%', delay: '0.3s', duration: '4.8s', size: 'text-lg' },
  { emoji: '🌷', left: '27%', delay: '1.4s', duration: '5.9s', size: 'text-2xl' },
  { emoji: '🎊', left: '34%', delay: '0.5s', duration: '5.2s', size: 'text-xl' },
  { emoji: '🌼', left: '43%', delay: '1.9s', duration: '6.4s', size: 'text-2xl' },
  { emoji: '💐', left: '52%', delay: '0.2s', duration: '5.6s', size: 'text-2xl' },
  { emoji: '🌸', left: '61%', delay: '1.1s', duration: '5.0s', size: 'text-xl' },
  { emoji: '✨', left: '69%', delay: '0.6s', duration: '4.6s', size: 'text-lg' },
  { emoji: '🌺', left: '77%', delay: '1.6s', duration: '6.0s', size: 'text-2xl' },
  { emoji: '🎉', left: '85%', delay: '0.4s', duration: '5.3s', size: 'text-xl' },
  { emoji: '🌸', left: '93%', delay: '1.2s', duration: '5.8s', size: 'text-2xl' },
];

/**
 * Center-screen celebratory popup shown to a store owner when Master Admin approves
 * their store or subscription plan upgrade.
 */
export default function ApprovalCelebrationModal({ celebration, onAcknowledge }) {
  if (!celebration) return null;

  const planKey = (celebration.plan_key || 'STARTER').toUpperCase();
  const tierTheme = getPlanTierTheme(planKey);
  const isUpgrade = celebration.type === 'PLAN_UPGRADE';
  const cycleLabel = celebration.billing_cycle === 'yearly' ? 'ប្រចាំឆ្នាំ' : 'ប្រចាំខែ';
  const formattedExpiry = celebration.expires_at
    ? new Date(celebration.expires_at).toLocaleDateString('km-KH', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : 'អចិន្ត្រៃយ៍';

  return (
    <div
      className="fixed inset-0 z-[100000] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden animate-in fade-in duration-300"
      role="dialog"
      aria-modal="true"
      aria-label="Congratulatory Store Approval Modal"
    >
      <style>{`
        @keyframes sabayPetalFall {
          0% {
            transform: translateY(-12vh) rotate(0deg) scale(0.85);
            opacity: 0;
          }
          12% {
            opacity: 0.95;
          }
          85% {
            opacity: 0.9;
          }
          100% {
            transform: translateY(108vh) rotate(320deg) scale(1.1);
            opacity: 0;
          }
        }
        @keyframes sabayFloatSlow {
          0%, 100% { transform: translateY(0px) rotate(-2deg); }
          50% { transform: translateY(-6px) rotate(2deg); }
        }
      `}</style>

      {/* Falling Flowers & Sparkles Layer */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        {PETAL_ITEMS.map((item, idx) => (
          <span
            key={idx}
            style={{
              left: item.left,
              top: '-10%',
              animation: `sabayPetalFall ${item.duration} linear ${item.delay} infinite`,
            }}
            className={`absolute select-none drop-shadow-lg ${item.size}`}
          >
            {item.emoji}
          </span>
        ))}
      </div>

      {/* Center Celebration Card */}
      <div className="relative z-10 max-w-lg w-full bg-white rounded-[2rem] shadow-[0_25px_80px_-15px_rgba(249,115,22,0.45)] border-2 border-amber-300/80 overflow-hidden animate-in zoom-in-95 duration-300">
        {/* Top Festive Floral Hero Banner */}
        <div className="relative bg-gradient-to-br from-slate-950 via-indigo-950 to-amber-950 px-6 pt-7 pb-6 text-center text-white overflow-hidden">
          <div className="absolute -top-16 -left-16 w-48 h-48 rounded-full bg-amber-400/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-16 -right-16 w-48 h-48 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />

          {/* Floral Corner Garlands */}
          <div className="flex items-center justify-between text-2xl sm:text-3xl mb-2 px-1 select-none">
            <span style={{ animation: 'sabayFloatSlow 3.4s ease-in-out infinite' }}>🌺🌸</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-black uppercase tracking-wider shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>APPROVED SUCCESSFULLY</span>
            </span>
            <span style={{ animation: 'sabayFloatSlow 3.8s ease-in-out infinite' }}>🌸🌺</span>
          </div>

          {/* Center Emblem Wreath */}
          <div className="relative inline-flex items-center justify-center my-2">
            <div className="absolute inset-0 rounded-full bg-amber-400/35 blur-xl animate-pulse" />
            <div className="relative p-2 rounded-3xl bg-white/10 border border-amber-300/50 backdrop-blur-sm shadow-2xl flex items-center gap-2">
              <span className="text-2xl select-none">💐</span>
              <PlanTierIcon planKey={planKey} size="lg" />
              <span className="text-2xl select-none">💐</span>
            </div>
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-300 to-emerald-200 mt-2 leading-snug">
            🎉 សូមអបអរសាទរ! 🌸
          </h2>
          <p className="text-xs sm:text-sm text-amber-100/95 font-bold mt-1.5 leading-relaxed">
            {isUpgrade ? (
              <>
                កញ្ចប់ <b className="text-white underline decoration-amber-400">{tierTheme.khTitle}</b> របស់ហាង{' '}
                <b className="text-amber-300">"{celebration.store_name}"</b> ត្រូវបាន Admin អនុម័តជោគជ័យហើយ!
              </>
            ) : (
              <>
                ហាង <b className="text-amber-300">"{celebration.store_name}"</b> ត្រូវបាន Admin អនុម័ត និងបើកដំណើរការជាផ្លូវការហើយ!
              </>
            )}
          </p>
        </div>

        {/* Body: Wishes + Plan Specs */}
        <div className="p-5 sm:p-6 space-y-4 bg-gradient-to-b from-amber-50/40 via-white to-white">
          {/* Warm Khmer Blessing & Flower Box */}
          <div className="relative rounded-2xl bg-gradient-to-r from-rose-50 via-amber-50 to-emerald-50 border border-amber-200/80 p-4 text-center space-y-1.5 shadow-2xs">
            <div className="text-xs font-black text-amber-800 flex items-center justify-center gap-1.5">
              <span>🌺</span>
              <span>ពាក្យជូនពរសិរីសួស្ដីជូនម្ចាស់ហាង</span>
              <span>🌺</span>
            </div>
            <p className="text-xs text-slate-700 font-bold leading-relaxed">
              ✨ សូមជូនពរឱ្យហាង <b className="text-[#ff6a00]">"{celebration.store_name}"</b> រកទទួលទានមានបាន លក់ដាច់កុះករ អតិថិជនហូរចូលឥតដាច់ មានភ្ញៀវគាំទ្រច្រើនឡើងៗ និងទទួលបានជោគជ័យជារៀងរាល់ថ្ងៃ! 🌸💐🎊
            </p>
          </div>

          {/* Approved Plan Highlights */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 space-y-0.5">
              <span className="text-[10px] font-bold text-slate-400 block">💎 កញ្ចប់សេវា</span>
              <span className="text-xs font-black text-slate-900 block truncate">{tierTheme.khTitle}</span>
              <span className="text-[10px] font-bold text-emerald-600 block">{planKey === 'FREE' ? 'ឥតគិតថ្លៃ' : cycleLabel}</span>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 space-y-0.5">
              <span className="text-[10px] font-bold text-slate-400 block">📦 ទំនិញ / បុគ្គលិក</span>
              <span className="text-xs font-black text-[#ff6a00] block">{celebration.max_products || 25} មុខ</span>
              <span className="text-[10px] font-bold text-slate-600 block">{celebration.max_staff || 1} គណនី</span>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 space-y-0.5">
              <span className="text-[10px] font-bold text-slate-400 block">📅 សុពលភាព</span>
              <span className="text-xs font-black text-blue-700 block truncate">{formattedExpiry}</span>
              <span className="text-[10px] font-bold text-emerald-600 block">🟢 សកម្ម Active</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
            {celebration.store_slug && (
              <a
                href={`/store/${celebration.store_slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs transition text-center border border-slate-200 shrink-0"
              >
                👁️ មើលមុខហាងផ្ទាល់
              </a>
            )}
            <button
              type="button"
              onClick={onAcknowledge}
              className="w-full flex-1 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-sm shadow-lg shadow-emerald-500/30 transition transform hover:scale-[1.01] active:scale-95 cursor-pointer flex items-center justify-center gap-2"
            >
              <span>🌸</span>
              <span>អរគុណ! ចាប់ផ្ដើមប្រើប្រាស់ភ្លាមៗ</span>
              <span>🚀</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
