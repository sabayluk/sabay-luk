import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-50 to-slate-100 px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl border border-slate-100 text-center">
        <div className="text-6xl font-black tracking-tight text-indigo-600 mb-2">
          404
        </div>
        <h1 className="text-xl font-bold text-slate-900 mb-2">
          រកមិនឃើញទំព័រនេះទេ
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          តំណភ្ជាប់ (Link) ដែលបងបានចូលអាចខុស ឬហាងនេះត្រូវបានផ្លាស់ប្តូរអាសយដ្ឋាន។
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
          >
            ទៅទំព័រដើម
          </Link>
          <Link
            href="/shop"
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            មើលទំនិញទាំងអស់
          </Link>
        </div>
      </div>
    </div>
  );
}
