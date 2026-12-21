'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function DashboardError({ error, reset }) {
  useEffect(() => {
    console.error('Admin Dashboard error:', error);
  }, [error]);

  const handleHardReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12 text-white">
      <div className="w-full max-w-lg rounded-3xl bg-slate-900 p-8 shadow-2xl border border-slate-800 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-3xl">
          🛠️
        </div>
        <h1 className="text-xl font-bold text-white mb-2">
          ផ្ទាំងគ្រប់គ្រង (Dashboard) ជួបបញ្ហាបណ្ដោះអាសន្ន
        </h1>
        <p className="text-sm text-slate-300 leading-relaxed mb-4">
          ទិន្នន័យរបស់បងនៅមានសុវត្ថិភាពលើ Cloud ដដែល។ សូមចុច «ព្យាយាមម្ដងទៀត» ឬ Refresh ទំព័រដើម្បីបន្តការងារ។
        </p>
        {error?.message ? (
          <div className="mb-6 rounded-xl bg-slate-800/80 border border-slate-700 px-3 py-2 text-xs text-rose-300 font-mono break-words text-left">
            {String(error.message).slice(0, 240)}
          </div>
        ) : null}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={() => reset?.()}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition cursor-pointer"
          >
            ព្យាយាមម្ដងទៀត
          </button>
          <button
            type="button"
            onClick={handleHardReload}
            className="inline-flex items-center justify-center rounded-xl bg-slate-800 border border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 transition cursor-pointer"
          >
            Refresh ទំព័រ
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl border border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 transition"
          >
            ទំព័រដើម
          </Link>
        </div>
      </div>
    </div>
  );
}
