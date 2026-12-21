'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    console.error('Global app error:', error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl border border-slate-100 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-3xl">
          ⚠️
        </div>
        <h1 className="text-xl font-bold text-slate-900 mb-2">
          មានបញ្ហាបច្ចេកទេសបណ្ដោះអាសន្ន
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          សូមអភ័យទោស ទំព័រនេះជួបបញ្ហាមិនរំពឹងទុក។ សូមចុច «ព្យាយាមម្ដងទៀត» ឬត្រឡប់ទៅទំព័រដើម។
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={() => reset?.()}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition cursor-pointer"
          >
            ព្យាយាមម្ដងទៀត
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            ទៅទំព័រដើម
          </Link>
        </div>
      </div>
    </div>
  );
}
