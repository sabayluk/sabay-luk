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

function createDefaultConfig(store) {
  const storeName = store?.name || 'ហាងរបស់យើង';
  const owner = store?.owner_name || 'បងម្ចាស់ហាង';
  return {
    enabled: true,
    botName: 'Jeny',
    ownerName: owner,
    telegramBotToken: '',
    telegramBotUsername: '',
    allowedGroupIds: '',
    geminiApiKey: '',
    greetingReply: `ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង ${storeName} តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?`,
    unknownPhotoReply: 'រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។',
    maxPhotosToSend: 4,
    autoDeductStock: true,
    prioritizeWholesale: true,
    enableVoiceSupport: true,
    enablePaymentSlipCheck: true,
    enableSalesReport: true,
    storePolicy: DEFAULT_POLICY,
    trainingExamples: DEFAULT_EXAMPLES,
  };
}

export default function JenyBotManagerView({ activeStore, onNotify }) {
  const storeId = activeStore?.id || 'store_default_sabayluk';
  const storeName = activeStore?.name || 'SABAY LUK';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [showBotToken, setShowBotToken] = useState(false);

  const [config, setConfig] = useState(() => createDefaultConfig(activeStore));

  useEffect(() => {
    let active = true;
    async function loadBotConfig() {
      setLoading(true);
      setSavedNotice('');
      const baseDefaults = createDefaultConfig(activeStore);
      try {
        const { data } = await supabase
          .from('stores')
          .select('settings, name, owner_name')
          .eq('id', storeId)
          .maybeSingle();

        const saved = data?.settings?.jeny_bot_config;
        if (active) {
          if (saved) {
            setConfig({
              ...baseDefaults,
              ...saved,
              trainingExamples: Array.isArray(saved.trainingExamples)
                ? saved.trainingExamples
                : baseDefaults.trainingExamples,
            });
          } else {
            setConfig(baseDefaults);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadBotConfig();
    return () => {
      active = false;
    };
  }, [storeId, activeStore]);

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
          storeId,
          telegramBotToken: (config.telegramBotToken || '').trim(),
          telegramBotUsername: (config.telegramBotUsername || '').trim(),
          allowedGroupIds: (config.allowedGroupIds || '').trim(),
          geminiApiKey: (config.geminiApiKey || '').trim(),
          updatedAt: new Date().toISOString(),
        },
      };

      const { error: updateErr } = await supabase
        .from('stores')
        .update({ settings: nextSettings, updated_at: new Date().toISOString() })
        .eq('id', storeId);

      if (updateErr) throw updateErr;

      const msg = `✅ បានរក្សាទុកការកំណត់ AI Bot សម្រាប់ហាង "${storeName}" រួចរាល់! (Bot នឹងអាប់ដេតក្នុង 1 នាទី)`;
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
        ⏳ កំពុងទាញទិន្នន័យ AI Bot សម្រាប់ហាង {storeName}...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner with Store Isolation Badge */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 text-white shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-3xl">🤖</span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-black tracking-tight">
                  គ្រប់គ្រង & បង្វឹក AI Bot (Full Option)
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black">
                  🏬 ហាង៖ {storeName}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                ទិន្នន័យ, ទំនិញ, ស្តុក, ការកុម្ម៉ង់ និងគោលការណ៍របស់ហាងនេះត្រូវបានបែងចែកដាច់ដោយឡែក ១០០% (ID: <code className="text-sky-300">{storeId}</code>)
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/shipping"
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold transition"
          >
            📦 ព្រីនប័ណ្ណដឹកជញ្ជូន
          </Link>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 text-xs font-black shadow-lg cursor-pointer transition"
          >
            {saving ? '⏳ កំពុងរក្សាទុក...' : '💾 រក្សាទុក & ផ្សាយទៅ Bot'}
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-4 py-3 rounded-xl text-xs font-bold">
          {savedNotice}
        </div>
      )}

      {/* 0. Store-Specific Telegram Bot & Group Isolation */}
      <div className="bg-white rounded-2xl border-2 border-indigo-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
          <div>
            <h3 className="text-sm font-black text-indigo-950">
              🔐 ការតភ្ជាប់ Telegram Bot & Group ដាច់ដោយឡែកសម្រាប់ហាង &quot;{storeName}&quot;
            </h3>
            <p className="text-[11px] text-slate-500">
              បំពេញ <b>Bot Token ផ្ទាល់ខ្លួន</b> ឬបំពេញ <b>Telegram Group IDs</b> របស់ហាងនេះ ដើម្បីកុំឱ្យច្រឡំទិន្នន័យជាមួយហាងផ្សេង
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-black border border-indigo-200">
            Store Isolation: 100% ដាច់ដោយឡែក
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-700">
              🤖 Telegram Bot Token ផ្ទាល់ខ្លួនរបស់ហាងនេះ (ពី @BotFather)
            </label>
            <div className="flex gap-1.5 mt-1">
              <input
                type={showBotToken ? 'text' : 'password'}
                value={config.telegramBotToken}
                onChange={(e) => setConfig((p) => ({ ...p, telegramBotToken: e.target.value }))}
                placeholder="ឧ. 9256610902:AAH... (ទុកទទេបើប្រើ Bot រួមជាមួយ Group ID)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setShowBotToken((s) => !s)}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
              >
                {showBotToken ? '🙈 លាក់' : '👁️ មើល'}
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              ✈️ ឈ្មោះ Bot Username (Optional)
            </label>
            <input
              type="text"
              value={config.telegramBotUsername}
              onChange={(e) => setConfig((p) => ({ ...p, telegramBotUsername: e.target.value }))}
              placeholder="ឧ. @MyStore_Order_Bot"
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              💬 Telegram Group IDs របស់ហាងនេះ (បំបែកដោយក្បៀស , )
            </label>
            <input
              type="text"
              value={config.allowedGroupIds}
              onChange={(e) => setConfig((p) => ({ ...p, allowedGroupIds: e.target.value }))}
              placeholder="ឧ. -1001748416600, -1001617842574"
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              💡 វាយ <code className="bg-slate-100 px-1 rounded font-bold">/groupid</code> ក្នុង Group Telegram របស់អ្នក នោះ Bot នឹងប្រាប់លេខ Group ID ភ្លាម!
            </p>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              🔑 Gemini API Key ផ្ទាល់ខ្លួនរបស់ហាងនេះ (Optional)
            </label>
            <input
              type="password"
              value={config.geminiApiKey}
              onChange={(e) => setConfig((p) => ({ ...p, geminiApiKey: e.target.value }))}
              placeholder="ទុកទទេដើម្បីប្រើ Gemini Key កណ្ដាលរបស់ប្រព័ន្ធ"
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* 1. Bot Settings & Full-Option Switches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-black text-slate-900 border-b border-slate-100 pb-2">
            ⚙️ មុខងារ Full Option របស់ Bot
          </h3>

          {[
            {
              key: 'enabled',
              title: '🟢 បើកដំណើរការ AI Bot សម្រាប់ហាងនេះ',
              desc: 'បិទប្រសិនបើមិនចង់ឱ្យ Bot ឆ្លើយតបក្នុង Group ហាងនេះជាបណ្ដោះអាសន្ន',
            },
            {
              key: 'autoDeductStock',
              title: '📉 កាត់ស្តុកស្វ័យប្រវត្តិ (SKU / Size / ពណ៌)',
              desc: 'ដកចំនួនស្តុកក្នុងហាងនេះដោយស្វ័យប្រវត្តិពេលម៉ូយកុម្ម៉ង់',
            },
            {
              key: 'prioritizeWholesale',
              title: '💰 ប្រើតម្លៃបោះដុំជាអាទិភាពសម្រាប់ Group ម៉ូយ',
              desc: 'បង្រៀនឱ្យ Bot ប្រាប់តម្លៃបោះដុំពេលម៉ូយសួរតម្លៃក្នុង Group',
            },
            {
              key: 'enableVoiceSupport',
              title: '🎙️ ស្ដាប់សារសំឡេង (Voice Message)',
              desc: 'អនុញ្ញាតឱ្យ Bot ស្ដាប់ Voice ខ្មែរពេលម៉ូយនិយាយកុម្ម៉ង់ ឬសួរតម្លៃ',
            },
            {
              key: 'enablePaymentSlipCheck',
              title: '💳 អានវិក្កយបត្រវេរលុយ (ABA / ACLEDA / KHQR)',
              desc: 'ស្រង់ចំនួនទឹកប្រាក់ និងលេខ Reference ពីរូបភាពវិក្កយបត្រ',
            },
            {
              key: 'enableSalesReport',
              title: '📊 អនុញ្ញាតឱ្យសួររបាយការណ៍លក់ប្រចាំថ្ងៃ/ខែ',
              desc: 'បូកសរុបចំនួនកុម្ម៉ង់ និងចំណូលជាក់ស្ដែងរបស់ហាងនេះពេលសួរក្នុង Telegram',
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-100/70"
            >
              <div className="pr-3">
                <div className="text-xs font-black text-slate-800">{item.title}</div>
                <div className="text-[11px] text-slate-500">{item.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={config[item.key] !== false}
                onChange={(e) => setConfig((p) => ({ ...p, [item.key]: e.target.checked }))}
                className="w-5 h-5 accent-blue-600 cursor-pointer shrink-0"
              />
            </label>
          ))}
        </div>

        {/* 2. Identity & Custom Replies */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-black text-slate-900 border-b border-slate-100 pb-2">
            💬 អត្តសញ្ញាណ & ការឆ្លើយតបស្វ័យប្រវត្តិ
          </h3>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">🤖 ឈ្មោះ Bot (ជំនួយការ)</label>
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
              🖼️ សារឆ្លើយតបពេល Bot មើលរូបភាពអត់ស្គាល់
            </label>
            <textarea
              rows={2}
              value={config.unknownPhotoReply}
              onChange={(e) => setConfig((p) => ({ ...p, unknownPhotoReply: e.target.value }))}
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs leading-relaxed"
            />
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 space-y-1">
            <div className="text-xs font-black text-indigo-900">
              💡 Commands ពិសេសក្នុង Telegram Group៖
            </div>
            <div className="text-[11px] text-indigo-800">
              • <code className="bg-white px-1.5 py-0.5 rounded font-mono font-bold">/groupid</code> ➡️ មើលលេខ Group ID សម្រាប់យកមកភ្ជាប់ហាង
            </div>
            <div className="text-[11px] text-indigo-800">
              • <code className="bg-white px-1.5 py-0.5 rounded font-mono font-bold">/setnum 15</code> ➡️ កំណត់លេខរៀងឱ្យរាប់ចាប់ពី <b>#16</b> ទៅ
            </div>
          </div>
        </div>
      </div>

      {/* 3. Store Policy Book */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div>
          <h3 className="text-sm font-black text-slate-900">
            📘 សៀវភៅគោលការណ៍ហាង &quot;{storeName}&quot; (Store Policy)
          </h3>
          <p className="text-[11px] text-slate-500">
            សរសេរគោលការណ៍ហាង, ថ្លៃដឹក, លេខកុងធនាគារ, ម៉ោងធ្វើការ, និងអក្សរកាត់របស់ម៉ូយសម្រាប់ហាងនេះតែមួយប៉ុណ្ណោះ
          </p>
        </div>
        <textarea
          rows={9}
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
              🎓 បង្វឹក Bot ដោយឧទាហរណ៍ពិត (Few-Shot Learning)
            </h3>
            <p className="text-[11px] text-slate-500">
              បង្រៀនមេរៀនផ្ទាល់ខ្លួនសម្រាប់ហាង &quot;{storeName}&quot; ឱ្យ Bot អានសារ និងឆ្លើយបានត្រឹមត្រូវ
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
                  🤖 ត្រូវឱ្យ Bot យល់ ឬឆ្លើយថា៖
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
            {saving ? '⏳ កំពុងរក្សាទុក...' : `💾 រក្សាទុកការកែប្រែសម្រាប់ហាង ${storeName}`}
          </button>
        </div>
      </div>
    </div>
  );
}
