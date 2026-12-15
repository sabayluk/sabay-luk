'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '../../supabase';

const DEFAULT_POLICY = `1. ថ្លៃដឹកជញ្ជូន៖
- ក្នុងរាជធានីភ្នំពេញ៖ $1.50
- តាមខេត្ត (J&T / វីរៈប៊ុនថាំ)៖ $2.50

2. ម៉ោងដឹកជញ្ជូន៖
- កុម្ម៉ង់មុនម៉ោង 3:00 រសៀល ដឹកចេញថ្ងៃហ្នឹង។ កុម្ម៉ង់ក្រោយម៉ោង 3:00 ដឹកចេញថ្ងៃស្អែក។

3. ការទូទាត់ប្រាក់៖
- ទទួលវេរលុយតាម ABA / ACLEDA / KHQR (សូមទម្លាក់វិក្កយបត្រក្នុង Group ពេលវេររួច)។

4. គោលការណ៍ប្ដូរទំនិញ៖
- អាចប្ដូរ Size បានក្នុងរយៈពេល 3 ថ្ងៃ (លុះត្រាតែស្បែកជើងនៅថ្មី មិនទាន់ពាក់ដើរដី)។

5. អក្សរកាត់ដែលម៉ូយចូលចិត្តសរសេរ៖
- ភព = ភ្នំពេញ
- កពស = កំពង់ស្ពឺ
- កពឆ = កំពង់ឆ្នាំង
- បត = បាត់ដំបង
- សរ = សៀមរាប`;

const DEFAULT_EXAMPLES = [
  {
    input: '0716429544 Size 42 បឹងស្នោ',
    output: 'នេះជា Order៖ លេខទូរស័ព្ទ = 0716429544, Size = 42, ទីតាំង = បឹងស្នោ',
  },
  {
    input: 'ប៉ោយប៉ែត 077785377 ៤៦',
    output: 'នេះជា Order៖ លេខទូរស័ព្ទ = 077785377, Size = 46, ទីតាំង = ប៉ោយប៉ែត',
  },
  {
    input: 'ដឹកទៅខេត្តប៉ុន្មានថ្ងៃបាន?',
    output: 'ចាសបង ដឹកទៅខេត្តប្រើពេលប្រហែល 1-2 ថ្ងៃ ថ្លៃដឹក $2.50 ចាស!',
  },
];

export default function JenyBotManagerView({ activeStore, onNotify }) {
  const storeId = activeStore?.id || 'store_default_sabayluk';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const [config, setConfig] = useState({
    enabled: true,
    botName: 'Jeny',
    ownerName: 'បង SNA',
    greetingReply:
      'ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?',
    unknownPhotoReply: 'រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។',
    maxPhotosToSend: 4,
    autoDeductStock: true,
    prioritizeWholesale: true,
    storePolicy: DEFAULT_POLICY,
    trainingExamples: DEFAULT_EXAMPLES,
  });

  useEffect(() => {
    let active = true;
    async function loadBotConfig() {
      setLoading(true);
      try {
        const { data } = await supabase
          .from('stores')
          .select('settings')
          .eq('id', storeId)
          .maybeSingle();

        const saved = data?.settings?.jeny_bot_config;
        if (active && saved) {
          setConfig((prev) => ({
            ...prev,
            ...saved,
            trainingExamples: Array.isArray(saved.trainingExamples)
              ? saved.trainingExamples
              : prev.trainingExamples,
          }));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadBotConfig();
    return () => {
      active = false;
    };
  }, [storeId]);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice('');
    try {
      const { data: currentRow, error: fetchErr } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      const currentSettings = currentRow?.settings || {};
      const nextSettings = {
        ...currentSettings,
        jeny_bot_config: {
          ...config,
          updatedAt: new Date().toISOString(),
        },
      };

      const { error: updateErr } = await supabase
        .from('stores')
        .update({ settings: nextSettings, updated_at: new Date().toISOString() })
        .eq('id', storeId);

      if (updateErr) throw updateErr;

      const msg = '✅ បានរក្សាទុកការកំណត់ និងមេរៀនបង្វឹក Jeny រួចរាល់! (Bot នឹងអាប់ដេតក្នុងរយៈពេល 1 នាទី)';
      setSavedNotice(msg);
      if (onNotify) onNotify(msg);
    } catch (err) {
      alert('❌ មិនអាចរក្សាទុកបានទេ៖ ' + (err?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const addExample = () => {
    setConfig((prev) => ({
      ...prev,
      trainingExamples: [...prev.trainingExamples, { input: '', output: '' }],
    }));
  };

  const updateExample = (idx, field, val) => {
    setConfig((prev) => {
      const list = [...prev.trainingExamples];
      list[idx] = { ...list[idx], [field]: val };
      return { ...prev, trainingExamples: list };
    });
  };

  const removeExample = (idx) => {
    setConfig((prev) => ({
      ...prev,
      trainingExamples: prev.trainingExamples.filter((_, i) => i !== idx),
    }));
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 font-bold">
        ⏳ កំពុងទាញទិន្នន័យការគ្រប់គ្រង Jeny AI Bot...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 text-white shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="text-3xl">🤖</span>
            <div>
              <h2 className="text-lg font-black tracking-tight">
                គ្រប់គ្រង & បង្វឹក Jeny AI Bot (Telegram)
              </h2>
              <p className="text-xs text-slate-300">
                កែប្រែពាក្យឆ្លើយតប, គោលការណ៍ហាង, និងបង្វឹកឧទាហរណ៍ឱ្យ Jeny កាន់តែឆ្លាតដោយផ្ទាល់ពីវេបសាយ
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/shipping"
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold transition"
          >
            📦 ទៅព្រីនប័ណ្ណដឹកជញ្ជូន
          </Link>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 text-xs font-black shadow-lg cursor-pointer transition"
          >
            {saving ? '⏳ កំពុងរក្សាទុក...' : '💾 រក្សាទុក & ផ្សាយទៅ Jeny'}
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-4 py-3 rounded-xl text-xs font-bold">
          {savedNotice}
        </div>
      )}

      {/* 1. Bot Settings & Switches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-black text-slate-900 border-b border-slate-100 pb-2">
            ⚙️ ការកំណត់មូលដ្ឋានរបស់ Bot
          </h3>

          <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <div className="text-xs font-black text-slate-800">បើកដំណើរការ Jeny AI Bot</div>
              <div className="text-[11px] text-slate-500">បិទប្រសិនបើមិនចង់ឱ្យ Bot ឆ្លើយតបក្នុង Group ជាបណ្ដោះអាសន្ន</div>
            </div>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig((p) => ({ ...p, enabled: e.target.checked }))}
              className="w-5 h-5 accent-emerald-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <div className="text-xs font-black text-slate-800">📉 កាត់ស្តុកស្វ័យប្រវត្តិ (SKU / Size / ពណ៌)</div>
              <div className="text-[11px] text-slate-500">ដកចំនួនស្តុកក្នុងវេបសាយដោយស្វ័យប្រវត្តិពេលម៉ូយកុម្ម៉ង់</div>
            </div>
            <input
              type="checkbox"
              checked={config.autoDeductStock}
              onChange={(e) => setConfig((p) => ({ ...p, autoDeductStock: e.target.checked }))}
              className="w-5 h-5 accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <div className="text-xs font-black text-slate-800">💰 ប្រើតម្លៃបោះដុំជាអាទិភាពសម្រាប់ Group ម៉ូយ</div>
              <div className="text-[11px] text-slate-500">បង្រៀនឱ្យ Jeny ប្រាប់តម្លៃបោះដុំពេលម៉ូយសួរតម្លៃក្នុង Group</div>
            </div>
            <input
              type="checkbox"
              checked={config.prioritizeWholesale}
              onChange={(e) => setConfig((p) => ({ ...p, prioritizeWholesale: e.target.checked }))}
              className="w-5 h-5 accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">🤖 ឈ្មោះ Bot</label>
              <input
                type="text"
                value={config.botName}
                onChange={(e) => setConfig((p) => ({ ...p, botName: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">👑 ឈ្មោះមេ (ម្ចាស់ហាង)</label>
              <input
                type="text"
                value={config.ownerName}
                onChange={(e) => setConfig((p) => ({ ...p, ownerName: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              📸 ចំនួនរូបភាពផ្ញើជូនអតិថិជនម្ដងៗ (1 - 6 រូប)
            </label>
            <input
              type="number"
              min="1"
              max="6"
              value={config.maxPhotosToSend}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  maxPhotosToSend: Math.max(1, Math.min(6, Number(e.target.value) || 4)),
                }))
              }
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
            />
          </div>
        </div>

        {/* 2. Custom Replies & Telegram Commands Guide */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-black text-slate-900 border-b border-slate-100 pb-2">
            💬 ពាក្យសម្ដី និងការឆ្លើយតបស្វ័យប្រវត្តិ
          </h3>

          <div>
            <label className="text-xs font-bold text-slate-700">
              👋 សារស្វាគមន៍ពេលមានអ្នកសួរសុខទុក្ខ ឬហៅឈ្មោះ Bot
            </label>
            <textarea
              rows={3}
              value={config.greetingReply}
              onChange={(e) => setConfig((p) => ({ ...p, greetingReply: e.target.value }))}
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs leading-relaxed"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              🖼️ សារឆ្លើយតបពេល Jeny មើលរូបភាពអត់ស្គាល់
            </label>
            <textarea
              rows={2}
              value={config.unknownPhotoReply}
              onChange={(e) => setConfig((p) => ({ ...p, unknownPhotoReply: e.target.value }))}
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs leading-relaxed"
            />
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 space-y-1.5">
            <div className="text-xs font-black text-indigo-900">
              💡 Command ពិសេសសម្រាប់មេប្រើក្នុង Telegram Group៖
            </div>
            <div className="text-[11px] text-indigo-800 leading-relaxed">
              • វាយ <code className="bg-white px-1.5 py-0.5 rounded font-mono font-bold">/setnum 15</code> ក្នុង Group ណាមួយ ➡️ Jeny នឹងចាប់ផ្ដើមរាប់លេខរៀងការកុម្ម៉ង់លើកក្រោយពី <b>#16</b> ទៅ!
            </div>
          </div>
        </div>
      </div>

      {/* 3. Store Policy Book */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              📘 សៀវភៅគោលការណ៍ហាង & ព័ត៌មានដឹកជញ្ជូន (Store Policy)
            </h3>
            <p className="text-[11px] text-slate-500">
              សរសេរគោលការណ៍ហាង, ថ្លៃដឹក, លេខកុងធនាគារ, ម៉ោងធ្វើការ, និងអក្សរកាត់របស់ម៉ូយនៅទីនេះ ដើម្បីឱ្យ Jeny ចាំ និងឆ្លើយបានត្រឹមត្រូវ
            </p>
          </div>
        </div>
        <textarea
          rows={10}
          value={config.storePolicy}
          onChange={(e) => setConfig((p) => ({ ...p, storePolicy: e.target.value }))}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs leading-relaxed font-sans bg-slate-50 focus:bg-white"
        />
      </div>

      {/* 4. Few-Shot Learning Examples Trainer */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              🎓 បង្វឹក Jeny ដោយឧទាហរណ៍ពិត (Few-Shot Learning)
            </h3>
            <p className="text-[11px] text-slate-500">
              បើឃើញ Jeny អានសារម៉ូយខុស ឬចង់បង្រៀនពាក្យថ្មី សូមបន្ថែមឧទាហរណ៍នៅខាងក្រោម៖
            </p>
          </div>
          <button
            type="button"
            onClick={addExample}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer"
          >
            + បន្ថែមមេរៀនថ្មី
          </button>
        </div>

        <div className="space-y-2.5">
          {config.trainingExamples.map((ex, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-start bg-slate-50 p-3 rounded-xl border border-slate-200"
            >
              <div className="md:col-span-5">
                <label className="text-[10px] font-bold text-slate-500">
                  📩 ពេលម៉ូយសួរ ឬផ្ញើសារ៖
                </label>
                <input
                  type="text"
                  value={ex.input}
                  onChange={(e) => updateExample(idx, 'input', e.target.value)}
                  placeholder='ឧ. "យក 1 គូ 42 កពស 0964145155"'
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="md:col-span-6">
                <label className="text-[10px] font-bold text-slate-500">
                  🤖 ត្រូវឱ្យ Jeny យល់ ឬឆ្លើយថា៖
                </label>
                <input
                  type="text"
                  value={ex.output}
                  onChange={(e) => updateExample(idx, 'output', e.target.value)}
                  placeholder='ឧ. "នេះជា Order: Size=42, ទីតាំង=កំពង់ស្ពឺ, ទូរស័ព្ទ=0964145155"'
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="md:col-span-1 text-right md:pt-5">
                <button
                  type="button"
                  onClick={() => removeExample(idx)}
                  className="px-2 py-1 text-rose-600 hover:bg-rose-100 rounded-lg text-xs font-bold cursor-pointer"
                  title="លុបឧទាហរណ៍"
                >
                  🗑️
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black shadow cursor-pointer"
          >
            {saving ? '⏳ កំពុងរក្សាទុក...' : '💾 រក្សាទុកការកែប្រែទាំងអស់'}
          </button>
        </div>
      </div>
    </div>
  );
}
