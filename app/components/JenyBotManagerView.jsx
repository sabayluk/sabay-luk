'use client';

import { useState, useEffect, useRef } from 'react';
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
  const owner = store?.owner_name || (!store?.id || store.id === 'store_default_sabayluk' ? 'បង SNA' : 'ម្ចាស់ហាង');
  return {
    enabled: true,
    botName: 'Jeny',
    ownerName: owner,
    telegramBotToken: '',
    telegramBotUsername: '',
    allowedGroupIds: '',
    geminiApiKey: '',
    bankRecipientName: !store?.id || store.id === 'store_default_sabayluk' ? 'SENGSOVEASNA' : '',
    bankAccountNumbers:
      !store?.id || store.id === 'store_default_sabayluk'
        ? '001410668, 010723080, 004500394, 103632777, 103632776'
        : '',
    greetingReply: `ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង ${storeName} តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?`,
    unknownPhotoReply: 'រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។',
    maxPhotosToSend: 4,
    autoDeductStock: true,
    prioritizeWholesale: true,
    enableVoiceSupport: true,
    replyMode: 'voice_only',
    enablePaymentSlipCheck: true,
    enableSalesReport: true,
    enableDailySummary: true,
    dailySummaryTime: '18:00',
    enablePaymentReminder: true,
    paymentReminderHours: 2,
    bossTelegramChatId: '',
    enableUnknownTermAlerts: true,
    unknownTermNotifyMode: 'digest',
    unknownTermDigestTime: '20:00',
    storePolicy: DEFAULT_POLICY,
    trainingExamples: DEFAULT_EXAMPLES,
  };
}

export default function JenyBotManagerView({
  activeStore,
  onNotify,
  initialSection = 'settings',
  autoPrintDeliveryCard = false,
  onToggleAutoPrint = null,
  onPrintDeliveryCard = null,
}) {
  const storeId = activeStore?.id || 'store_default_sabayluk';
  const storeName = activeStore?.name || (storeId === 'store_default_sabayluk' ? 'បង SNA' : 'ហាងរបស់យើង');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [showBotToken, setShowBotToken] = useState(false);
  const [showGeminiKeys, setShowGeminiKeys] = useState(false);

  const [section, setSection] = useState(initialSection || 'settings');
  const [settingsSubTab, setSettingsSubTab] = useState('connect'); // 'connect' | 'features' | 'train' | 'test'
  const [trainSubTab, setTrainSubTab] = useState('pending'); // 'pending' | 'rules' | 'policy' | 'global'
  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  const [telegramSlips, setTelegramSlips] = useState([]);
  const [telegramOrders, setTelegramOrders] = useState([]);
  const [learnedNotes, setLearnedNotes] = useState([]);
  const [newLearnedNote, setNewLearnedNote] = useState('');
  const [savingLearnedNote, setSavingLearnedNote] = useState(false);
  const [editingLearnedIdx, setEditingLearnedIdx] = useState(-1);
  const [editingLearnedText, setEditingLearnedText] = useState('');
  const [unknownTerms, setUnknownTerms] = useState([]);
  const [unknownFilter, setUnknownFilter] = useState('pending');
  const [teachDrafts, setTeachDrafts] = useState({});
  const [teachAsExample, setTeachAsExample] = useState({});
  const [teachAsGlobal, setTeachAsGlobal] = useState({});
  const [globalKnowledge, setGlobalKnowledge] = useState([]);
  const [newGlobalTerm, setNewGlobalTerm] = useState('');
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [teachSavingId, setTeachSavingId] = useState('');
  const isMainStore = storeId === 'store_default_sabayluk';
  const [loadingTgData, setLoadingTgData] = useState(false);
  const [botStatus, setBotStatus] = useState({
    checking: false,
    online: null,
    botUsername: '',
    groups: [],
    error: '',
    testedAt: '',
  });

  const checkBotConnection = async (sendTestMessage = false, overrideCfg = null) => {
    const targetCfg = overrideCfg || config;
    setBotStatus((prev) => ({ ...prev, checking: true, error: '' }));
    try {
      const res = await fetch('/api/telegram-bot/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: targetCfg?.telegramBotToken || '',
          allowedGroupIds: targetCfg?.allowedGroupIds || '',
          storeName,
          sendTestMessage,
        }),
      });
      const rawRes = await res.text();
      let data = null;
      try {
        data = JSON.parse(rawRes);
      } catch {
        data = {
          ok: false,
          error: 'Server ឆ្លើយតបយឺត ឬមានបញ្ហាបណ្ដោះអាសន្ន — សូមចុចតេស្តម្ដងទៀតណាបង!',
        };
      }
      setBotStatus({
        checking: false,
        online: Boolean(data?.online),
        botUsername: data?.botUsername || '',
        groups: Array.isArray(data?.groups) ? data.groups : [],
        error: data?.error || '',
        testedAt: sendTestMessage ? new Date().toLocaleTimeString('km-KH') : '',
      });
      if (sendTestMessage && onNotify) {
        const sentCount = (data?.groups || []).filter((g) => g.sentTest).length;
        if (data?.online && sentCount > 0) {
          onNotify(`✅ ភ្ជាប់ Bot (${data.botUsername}) ជោគជ័យ! បានផ្ញើសារតេស្តចូល ${sentCount} Group!`);
        } else if (data?.online && (data?.groups || []).length === 0) {
          onNotify(`🟢 Bot (${data.botUsername}) Online! តែមិនទាន់មាន Group ID ទេ — សូមវាយ /groupid ក្នុង Group រួចដាក់ចូលប្រអប់។`);
        } else {
          onNotify(`⚠️ ${data?.error || 'តេស្តភ្ជាប់មិនបានជោគជ័យទេ សូមពិនិត្យ Bot Token និង Group ID'}`);
        }
      }
    } catch (err) {
      setBotStatus((prev) => ({
        ...prev,
        checking: false,
        online: false,
        error: err?.message || 'មិនអាចតភ្ជាប់បាន',
      }));
    }
  };

  const [simInput, setSimInput] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [simHistory, setSimHistory] = useState([]);
  const [simImages, setSimImages] = useState([]); // [{ previewUrl, mimeType, data }]
  const [simDragOver, setSimDragOver] = useState(false);
  const simFileInputRef = useRef(null);

  const compressImageForSim = (file) =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1024;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ previewUrl: dataUrl, mimeType: 'image/jpeg', data: base64 });
        };
        img.onerror = () => resolve(null);
        img.src = String(reader.result || '');
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });

  const addSimImageFiles = async (fileList) => {
    const arr = Array.from(fileList || []).filter((f) => f && f.type?.startsWith('image/'));
    if (arr.length === 0) return;
    const slotsLeft = Math.max(0, 4 - simImages.length);
    const toProcess = arr.slice(0, slotsLeft);
    const compressed = (await Promise.all(toProcess.map(compressImageForSim))).filter(Boolean);
    if (compressed.length > 0) {
      setSimImages((prev) => [...prev, ...compressed].slice(0, 4));
    }
  };

  const runBotSimulation = async (overrideMsg = null) => {
    const textToTest = String(overrideMsg !== null ? overrideMsg : simInput).trim();
    const imagesToSend = overrideMsg !== null ? [] : simImages;
    if ((!textToTest && imagesToSend.length === 0) || simLoading) return;
    if (overrideMsg === null) {
      setSimInput('');
      setSimImages([]);
    }
    setSimHistory((prev) => [
      ...prev.slice(-8),
      {
        role: 'user',
        text: textToTest,
        images: imagesToSend.map((im) => im.previewUrl),
      },
    ]);
    setSimLoading(true);
    try {
      const res = await fetch('/api/telegram-bot/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          message: textToTest,
          images: imagesToSend.map(({ mimeType, data }) => ({ mimeType, data })),
          config,
        }),
      });
      const rawRes = await res.text();
      let data = null;
      try {
        data = JSON.parse(rawRes);
      } catch {
        data = {
          ok: false,
          error: 'Server ឆ្លើយតបយឺត ឬមានបញ្ហាបណ្ដោះអាសន្ន — សូមចុចតេស្តម្ដងទៀតណាបង!',
        };
      }
      setSimHistory((prev) => [
        ...prev,
        {
          role: 'bot',
          type: data?.detectedType || 'question',
          text: data?.ok ? data.reply : `⚠️ ${data?.error || 'មិនអាចតេស្តបានទេ'}`,
        },
      ]);
    } catch (err) {
      setSimHistory((prev) => [
        ...prev,
        { role: 'bot', type: 'error', text: `⚠️ ${err?.message || 'Network error'}` },
      ]);
    } finally {
      setSimLoading(false);
    }
  };
  const [slipSearch, setSlipSearch] = useState('');
  const [slipStatusFilter, setSlipStatusFilter] = useState('all');
  const [slipDateFilter, setSlipDateFilter] = useState('all');
  const [slipCustomDate, setSlipCustomDate] = useState(() =>
    new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [tgOrderSearch, setTgOrderSearch] = useState('');
  const [tgOrderStatusFilter, setTgOrderStatusFilter] = useState('all');
  const [lightboxSlip, setLightboxSlip] = useState(null);
  const [selectedGroupDetail, setSelectedGroupDetail] = useState(null);
  const [groupDetailDateFilter, setGroupDetailDateFilter] = useState('all');
  const [groupDetailCustomDate, setGroupDetailCustomDate] = useState(() =>
    new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
  );

  const downloadCsvFile = (filename, headers, rows) => {
    if (typeof window === 'undefined') return;
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(esc).join(','),
      ...rows.map((r) => r.map(esc).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    if (onNotify) onNotify(`📥 ទាញយករបាយការណ៍ ${filename} រួចរាល់!`);
  };

  const [config, setConfig] = useState(() => createDefaultConfig(activeStore));

  const loadTelegramData = async () => {
    setLoadingTgData(true);
    try {
      const [{ data: storeRow }, { data: ordRows }] = await Promise.all([
        supabase.from('stores').select('settings').eq('id', storeId).maybeSingle(),
        supabase
          .from('orders')
          .select('*')
          .eq('store_id', storeId)
          .or('order_type.eq.telegram,payment_method.eq.TELEGRAM_GROUP')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);
      const slips = Array.isArray(storeRow?.settings?.telegram_slips)
        ? storeRow.settings.telegram_slips
        : [];
      setTelegramSlips(slips);
      setTelegramOrders(Array.isArray(ordRows) ? ordRows : []);
    } catch (err) {
      console.warn('Could not load Telegram slips/orders:', err?.message);
    } finally {
      setLoadingTgData(false);
    }
  };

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
        const slips = Array.isArray(data?.settings?.telegram_slips)
          ? data.settings.telegram_slips
          : [];
        const notes = Array.isArray(data?.settings?.jeny_learned_notes)
          ? data.settings.jeny_learned_notes
          : [];
        const unkTerms = Array.isArray(data?.settings?.jeny_unknown_terms)
          ? data.settings.jeny_unknown_terms
          : [];
        let gList = Array.isArray(data?.settings?.jeny_global_knowledge)
          ? data.settings.jeny_global_knowledge
          : [];
        if (storeId !== 'store_default_sabayluk') {
          const { data: defStore } = await supabase
            .from('stores')
            .select('settings')
            .eq('id', 'store_default_sabayluk')
            .maybeSingle();
          if (Array.isArray(defStore?.settings?.jeny_global_knowledge)) {
            gList = defStore.settings.jeny_global_knowledge;
          }
        }
        if (active) {
          setTelegramSlips(slips);
          setLearnedNotes(notes);
          setUnknownTerms(unkTerms);
          setGlobalKnowledge(gList);
          if (saved) {
            const mergedCfg = {
              ...baseDefaults,
              ...saved,
              trainingExamples: Array.isArray(saved.trainingExamples)
                ? saved.trainingExamples
                : baseDefaults.trainingExamples,
            };
            setConfig(mergedCfg);
            checkBotConnection(false, mergedCfg);
          } else {
            setConfig(baseDefaults);
            checkBotConnection(false, baseDefaults);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadBotConfig();
    loadTelegramData();

    const ch = supabase
      .channel(`jeny-tg-live-${storeId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'stores', filter: `id=eq.${storeId}` },
        (payload) => {
          const nextSlips = payload?.new?.settings?.telegram_slips;
          if (Array.isArray(nextSlips)) setTelegramSlips(nextSlips);
          const nextNotes = payload?.new?.settings?.jeny_learned_notes;
          if (Array.isArray(nextNotes)) setLearnedNotes(nextNotes);
          const nextUnk = payload?.new?.settings?.jeny_unknown_terms;
          if (Array.isArray(nextUnk)) setUnknownTerms(nextUnk);
          const nextGlobal = payload?.new?.settings?.jeny_global_knowledge;
          if (Array.isArray(nextGlobal)) setGlobalKnowledge(nextGlobal);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${storeId}` },
        () => {
          loadTelegramData();
        }
      )
      .subscribe();

    return () => {
      active = false;
      if (ch && supabase?.removeChannel) supabase.removeChannel(ch);
    };
  }, [storeId, activeStore]);

  const updateSlipStatus = async (slipId, nextStatus) => {
    try {
      const { data: currentRow } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle();
      const curSettings = currentRow?.settings || {};
      const list = Array.isArray(curSettings.telegram_slips) ? curSettings.telegram_slips : [];
      const targetSlip = list.find((s) => s.id === slipId);
      const updated = list.map((s) => (s.id === slipId ? { ...s, status: nextStatus } : s));
      const rejectMsg =
        nextStatus === 'rejected' && targetSlip
          ? `❌ **សូមអភ័យទោសបង! Slip នេះមិនត្រឹមត្រូវទេ** 🙏\n` +
            `━━━━━━━━━━━━━━━━━━\n` +
            (targetSlip.amount ? `💰 ចំនួនទឹកប្រាក់៖ **${targetSlip.amount}**\n` : '') +
            (targetSlip.reference ? `🔖 លេខ Ref៖ \`${targetSlip.reference}\`\n` : '') +
            `📌 ស្ថានភាព៖ បដិសេធ អត់ឃើញលុយចូលកុង\n` +
            `👉 សូមបងជួយពិនិត្យ និង **ផ្ញើ Slip ថ្មីម្ដងទៀត** ផងណាបង ដើម្បីហាងរៀបចំទំនិញជូនចា៎! 💐✨`
          : nextStatus === 'verified' && targetSlip
          ? `✅ **បានបង់ប្រាក់ជោគជ័យ!** 🎉✨\n` +
            `━━━━━━━━━━━━━━━━━━\n` +
            (targetSlip.amount ? `💰 ចំនួនទឹកប្រាក់៖ **${targetSlip.amount}**\n` : '') +
            (targetSlip.reference ? `🔖 លេខ Ref៖ \`${targetSlip.reference}\`\n` : '') +
            `🙏 អរគុណច្រើនបង! 💐💖`
          : '';
      let sentDirect = false;
      const botTok = String(config?.telegramBotToken || '').trim();
      if (rejectMsg && targetSlip?.chat_id && botTok) {
        try {
          const tgRes = await fetch(`https://api.telegram.org/bot${botTok}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: targetSlip.chat_id, text: rejectMsg, parse_mode: 'Markdown' }),
          });
          if (tgRes.ok) sentDirect = true;
        } catch (_) {}
      }
      const prevNotices = Array.isArray(curSettings.pending_admin_slip_notices) ? curSettings.pending_admin_slip_notices : [];
      const nextNotices =
        rejectMsg && targetSlip?.chat_id && !sentDirect
          ? [...prevNotices, { id: `N-${Date.now()}`, chat_id: targetSlip.chat_id, text: rejectMsg }].slice(-20)
          : prevNotices;
      await supabase
        .from('stores')
        .update({
          settings: { ...curSettings, telegram_slips: updated, pending_admin_slip_notices: nextNotices },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);
      setTelegramSlips(updated);
      if (onNotify) {
        onNotify(nextStatus === 'verified' ? '✅ បានអនុម័ត Slip រួចរាល់!' : '❌ បានបដិសេធ Slip រួចរាល់!');
      }
    } catch (err) {
      alert('❌ មិនអាចកែប្រែស្ថានភាព Slip បានទេ៖ ' + (err?.message || 'Unknown error'));
    }
  };

  const updateTelegramOrderStatus = async (orderId, nextStatus) => {
    try {
      await supabase.from('orders').update({ status: nextStatus }).eq('order_id', orderId);
      setTelegramOrders((prev) =>
        prev.map((o) => (o.order_id === orderId ? { ...o, status: nextStatus } : o))
      );
      if (onNotify) onNotify(`✅ បានប្តូរស្ថានភាព ${orderId} ទៅ ${nextStatus}`);
    } catch (err) {
      alert('❌ មិនអាចប្តូរស្ថានភាព Order បានទេ៖ ' + (err?.message || 'Unknown error'));
    }
  };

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
          bossTelegramChatId: (config.bossTelegramChatId || '').trim(),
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

  const handleTeachUnknownTerm = async (item) => {
    const answer = String(teachDrafts[item.id] || '').trim();
    if (!answer) {
      alert('សូមវាយអត្ថន័យ ឬចម្លើយដែលត្រឹមត្រូវជាមុនសិន!');
      return;
    }
    setTeachSavingId(item.id);
    try {
      const { data: cur, error: fetchErr } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      const curSettings = cur?.settings && typeof cur.settings === 'object' ? cur.settings : {};
      const curTerms = Array.isArray(curSettings.jeny_unknown_terms) ? [...curSettings.jeny_unknown_terms] : [];
      const curNotes = Array.isArray(curSettings.jeny_learned_notes) ? curSettings.jeny_learned_notes : [];
      const curCfg = curSettings.jeny_bot_config && typeof curSettings.jeny_bot_config === 'object' ? curSettings.jeny_bot_config : {};

      const nextTerms = curTerms.map((it) =>
        it?.id === item.id
          ? {
              ...it,
              status: 'taught',
              owner_answer: answer,
              resolved_at: new Date().toISOString(),
            }
          : it
      );

      const noteText =
        answer.includes('=') || answer.includes('មានន័យថា')
          ? answer
          : `${item.term} = ${answer}`;
      const nextNotes = Array.from(new Set([noteText, ...curNotes])).slice(0, 100);

      let nextCfg = curCfg;
      if (teachAsExample[item.id]) {
        const prevExamples = Array.isArray(curCfg.trainingExamples)
          ? curCfg.trainingExamples
          : Array.isArray(config.trainingExamples)
          ? config.trainingExamples
          : [];
        const newEx = { input: item.snippet || item.term, output: answer };
        const nextExamples = [newEx, ...prevExamples].slice(0, 60);
        nextCfg = { ...curCfg, trainingExamples: nextExamples };
        setConfig((p) => ({ ...p, trainingExamples: nextExamples }));
      }

      const { error: upErr } = await supabase
        .from('stores')
        .update({
          settings: {
            ...curSettings,
            jeny_unknown_terms: nextTerms,
            jeny_learned_notes: nextNotes,
            ...(teachAsExample[item.id] ? { jeny_bot_config: nextCfg } : {}),
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);
      if (upErr) throw upErr;

      setUnknownTerms(nextTerms);
      setLearnedNotes(nextNotes);
      if (isMainStore && teachAsGlobal[item.id]) {
        const nextGlobal = Array.from(new Set([noteText, ...globalKnowledge])).slice(0, 150);
        const { data: defCur } = await supabase
          .from('stores')
          .select('settings')
          .eq('id', 'store_default_sabayluk')
          .maybeSingle();
        await supabase
          .from('stores')
          .update({
            settings: { ...(defCur?.settings || {}), jeny_global_knowledge: nextGlobal },
            updated_at: new Date().toISOString(),
          })
          .eq('id', 'store_default_sabayluk');
        setGlobalKnowledge(nextGlobal);
      }
      setTeachDrafts((p) => ({ ...p, [item.id]: '' }));
      if (onNotify) {
        onNotify(
          `🎓 បានបង្រៀន & Upgrade ${config.botName || 'Jeny'} រួចរាល់${isMainStore && teachAsGlobal[item.id] ? ' (🌐 ចែករំលែកគ្រប់ហាង!)' : ''}: "${noteText}"`
        );
      }
    } catch (err) {
      alert('❌ មិនអាចរក្សាទុកចំណេះដឹងបានទេ៖ ' + (err?.message || 'Unknown error'));
    } finally {
      setTeachSavingId('');
    }
  };

  const handleDismissUnknownTerm = async (unkId) => {
    try {
      const { data: cur } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle();
      const curSettings = cur?.settings && typeof cur.settings === 'object' ? cur.settings : {};
      const curTerms = Array.isArray(curSettings.jeny_unknown_terms) ? curSettings.jeny_unknown_terms : [];
      const nextTerms = curTerms.map((it) =>
        it?.id === unkId ? { ...it, status: 'dismissed', resolved_at: new Date().toISOString() } : it
      );
      await supabase
        .from('stores')
        .update({
          settings: { ...curSettings, jeny_unknown_terms: nextTerms },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);
      setUnknownTerms(nextTerms);
      if (onNotify) onNotify('⏭️ បានរំលងពាក្យនេះរួចរាល់');
    } catch {}
  };

  const handleDeleteUnknownTerm = async (unkId) => {
    try {
      const { data: cur } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle();
      const curSettings = cur?.settings && typeof cur.settings === 'object' ? cur.settings : {};
      const curTerms = Array.isArray(curSettings.jeny_unknown_terms) ? curSettings.jeny_unknown_terms : [];
      const nextTerms = curTerms.filter((it) => it?.id !== unkId);
      await supabase
        .from('stores')
        .update({
          settings: { ...curSettings, jeny_unknown_terms: nextTerms },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);
      setUnknownTerms(nextTerms);
      if (onNotify) onNotify('🗑️ បានលុបចេញពីបញ្ជីរួចរាល់');
    } catch {}
  };

  const LEARNED_NOTE_TEMPLATES = [
    'កែ46 = ប្ដូរទំហំពីលេខចាស់ទៅ 46',
    '15$+2$ដឹក = ទំនិញ $15 + សេវាដឹក $2',
    'យកមួយដូរមួយ ថែម3$ = ប្ដូរទំនិញ ដោយបង់ថ្លៃបន្ថែម $3',
    'បត = ខេត្តបាត់ដំបង, កដ = ខេត្តកណ្តាល',
    'យកម៉ោង11.30 = ម៉ោងដឹកជញ្ជូន/ទទួលទំនិញ 11:30',
  ];

  const saveLearnedNotesToStore = async (nextNotes, notifyMsg) => {
    const cleanList = Array.from(
      new Set((nextNotes || []).map((n) => String(n || '').trim()).filter(Boolean))
    ).slice(0, 100);
    setLearnedNotes(cleanList);
    const { data: cur } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    const curSettings = cur?.settings && typeof cur.settings === 'object' ? cur.settings : {};
    await supabase
      .from('stores')
      .update({
        settings: { ...curSettings, jeny_learned_notes: cleanList },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);
    if (onNotify && notifyMsg) onNotify(notifyMsg);
  };

  const handleAddLearnedNote = async () => {
    const clean = String(newLearnedNote || '').trim();
    if (!clean) return;
    setSavingLearnedNote(true);
    try {
      const nextNotes = [clean, ...learnedNotes];
      await saveLearnedNotesToStore(nextNotes, `🧠 បានបន្ថែមច្បាប់ថ្មីសម្រាប់ហាងនេះ៖ "${clean}"`);
      setNewLearnedNote('');
    } catch (err) {
      alert('❌ មិនអាចរក្សាទុកចំណេះដឹងបានទេ៖ ' + (err?.message || 'Unknown error'));
    } finally {
      setSavingLearnedNote(false);
    }
  };

  const handleSaveEditLearnedNote = async (idx) => {
    const clean = String(editingLearnedText || '').trim();
    if (!clean) return;
    setSavingLearnedNote(true);
    try {
      const nextNotes = learnedNotes.map((n, i) => (i === idx ? clean : n));
      await saveLearnedNotesToStore(nextNotes, '✅ បានកែប្រែចំណេះដឹងរួចរាល់');
      setEditingLearnedIdx(-1);
      setEditingLearnedText('');
    } catch (err) {
      alert('❌ មិនអាចកែប្រែចំណេះដឹងបានទេ៖ ' + (err?.message || 'Unknown error'));
    } finally {
      setSavingLearnedNote(false);
    }
  };

  const handleDeleteLearnedNote = async (idx) => {
    const nextNotes = learnedNotes.filter((_, i) => i !== idx);
    if (editingLearnedIdx === idx) {
      setEditingLearnedIdx(-1);
      setEditingLearnedText('');
    }
    try {
      await saveLearnedNotesToStore(nextNotes, '🗑️ បានលុបចំណេះដឹងចេញរួចរាល់');
    } catch {}
  };

  const handleAddGlobalKnowledge = async () => {
    const clean = String(newGlobalTerm || '').trim();
    if (!clean) return;
    setSavingGlobal(true);
    try {
      const { data: cur } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', 'store_default_sabayluk')
        .maybeSingle();
      const curSettings = cur?.settings && typeof cur.settings === 'object' ? cur.settings : {};
      const prevGlobal = Array.isArray(curSettings.jeny_global_knowledge) ? curSettings.jeny_global_knowledge : [];
      const nextGlobal = Array.from(new Set([clean, ...prevGlobal])).slice(0, 150);
      await supabase
        .from('stores')
        .update({
          settings: { ...curSettings, jeny_global_knowledge: nextGlobal },
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'store_default_sabayluk');
      setGlobalKnowledge(nextGlobal);
      setNewGlobalTerm('');
      if (onNotify) onNotify(`🌐 បានបន្ថែមចំណេះដឹងរួមគ្រប់ហាង: "${clean}"`);
    } catch (err) {
      alert('❌ មិនអាចរក្សាទុកចំណេះដឹងរួមបានទេ៖ ' + (err?.message || 'Unknown error'));
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleDeleteGlobalKnowledge = async (idx) => {
    const nextGlobal = globalKnowledge.filter((_, i) => i !== idx);
    setGlobalKnowledge(nextGlobal);
    try {
      const { data: cur } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', 'store_default_sabayluk')
        .maybeSingle();
      await supabase
        .from('stores')
        .update({
          settings: { ...(cur?.settings || {}), jeny_global_knowledge: nextGlobal },
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'store_default_sabayluk');
      if (onNotify) onNotify('🗑️ បានលុបចំណេះដឹងរួមរួចរាល់');
    } catch {}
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

  const toKhmerDate = (d) => {
    const t = new Date(d).getTime();
    if (!Number.isFinite(t)) return '';
    return new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);
  };
  const todayStr = toKhmerDate(Date.now());
  const yesterdayStr = toKhmerDate(Date.now() - 86400 * 1000);
  const monthPrefix = todayStr.slice(0, 7);
  const yearPrefix = todayStr.slice(0, 4);

  const getOrderQty = (ord) => {
    if (!Array.isArray(ord?.items)) return 1;
    const sum = ord.items.reduce((acc, it) => acc + (Number(it?.quantity || it?.qty) || 1), 0);
    return sum > 0 ? sum : 1;
  };

  const matchDatePeriod = (dStr, period) => {
    if (period === 'all') return true;
    if (!dStr) return false;
    if (period === 'today') return dStr === todayStr;
    if (period === 'yesterday') return dStr === yesterdayStr;
    if (period === 'month') return dStr.startsWith(monthPrefix);
    if (period === 'year') return dStr.startsWith(yearPrefix);
    if (period === 'custom') return dStr === slipCustomDate;
    return true;
  };

  const parseSlipMoney = (s) => {
    const rawAmt = String(s?.amount || '');
    const isKHR =
      String(s?.currency || '').toUpperCase() === 'KHR' ||
      rawAmt.includes('៛') ||
      /khr|រៀល/i.test(rawAmt);
    const rawNum = parseFloat(rawAmt.replace(/[^0-9.]/g, '')) || 0;
    if (isKHR) {
      const khr = rawNum > 0 ? rawNum : Math.round((Number(s?.amount_usd) || 0) * 4100);
      return { isKHR: true, khr, usd: 0 };
    }
    const usd = Number(s?.amount_usd) > 0 ? Number(s.amount_usd) : rawNum;
    return { isKHR: false, khr: 0, usd };
  };

  const calcPeriodSummary = (periodKey) => {
    const pOrds = telegramOrders.filter((o) => {
      const st = String(o?.status || 'Pending').toLowerCase();
      if (st === 'cancelled' || st === 'refunded') return false;
      return matchDatePeriod(o?.created_at ? toKhmerDate(o.created_at) : '', periodKey);
    });
    const pSlips = telegramSlips.filter((s) => {
      const dStr = s?.transaction_date || (s?.created_at ? toKhmerDate(s.created_at) : '');
      return matchDatePeriod(dStr, periodKey);
    });
    const ordersCount = pOrds.length;
    const qtySold = pOrds.reduce((sum, o) => sum + getOrderQty(o), 0);
    const totalMoney = pOrds.reduce((sum, o) => sum + Number(o?.total_amount || 0), 0);
    const debtMoney = pOrds
      .filter((o) => String(o?.status || 'Pending').toLowerCase() === 'pending')
      .reduce((sum, o) => sum + Number(o?.total_amount || 0), 0);
    let verifiedSlipUsd = 0;
    for (const s of pSlips) {
      if (s?.status === 'verified') {
        const { usd, khr } = parseSlipMoney(s);
        verifiedSlipUsd += usd + khr / 4100;
      }
    }
    return { ordersCount, qtySold, totalMoney, verifiedSlipUsd, debtMoney };
  };

  const dayStats = calcPeriodSummary('today');
  const monthStats = calcPeriodSummary('month');
  const yearStats = calcPeriodSummary('year');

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
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-black inline-flex items-center gap-1 ${
                    botStatus.checking
                      ? 'bg-slate-700 text-slate-200'
                      : botStatus.online
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : botStatus.online === false
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {botStatus.checking
                    ? '⏳ កំពុងពិនិត្យ Bot...'
                    : botStatus.online
                    ? `🟢 Online${botStatus.botUsername ? ` (${botStatus.botUsername})` : ''}`
                    : botStatus.online === false
                    ? '🔴 Offline'
                    : '⚪ Bot Status'}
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

      {/* Navigation Tabs: Slips | Telegram Orders | Bot Settings */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('slips')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer inline-flex items-center gap-2 ${
              section === 'slips'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <span>💳</span>
            <span>បង្កាន់ដៃ Slip & Ref ({telegramSlips.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('orders')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer inline-flex items-center gap-2 ${
              section === 'orders'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <span>📦</span>
            <span>ការកុម្ម៉ង់ Telegram ({telegramOrders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('settings')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer inline-flex items-center gap-2 ${
              section === 'settings'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <span>⚙️</span>
            <span>កំណត់ Bot &amp; បង្វឹក Jeny</span>
            {unknownTerms.filter((u) => (u?.status || 'pending') === 'pending').length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                {unknownTerms.filter((u) => (u?.status || 'pending') === 'pending').length}
              </span>
            )}
          </button>
        </div>

        {(section === 'slips' || section === 'orders') && (
          <div className="flex flex-wrap items-center gap-2">
            {onToggleAutoPrint && (
              <button
                type="button"
                onClick={onToggleAutoPrint}
                className={`px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer inline-flex items-center gap-1.5 ${
                  autoPrintDeliveryCard
                    ? 'bg-orange-500 text-white border-orange-600 shadow-xs'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
                title="បិទ/បើក Auto-Print Delivery Card ភ្លាមៗពេលមាន Order ថ្មីចូល"
              >
                <span>🖨️</span>
                <span>Auto-Print ដឹកជញ្ជូន: {autoPrintDeliveryCard ? 'បើក ✅' : 'បិទ'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={loadTelegramData}
              disabled={loadingTgData}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer transition disabled:opacity-50"
            >
              {loadingTgData ? '⏳ កំពុងទាញ...' : '🔄 ទាញទិន្នន័យថ្មី'}
            </button>
          </div>
        )}
      </div>

      {/* ================= SLIPS TAB ================= */}
      {section === 'slips' && (() => {
        const dateFilteredSlips = telegramSlips.filter((s) => {
          const dStr = s.transaction_date || (s.created_at ? toKhmerDate(s.created_at) : '');
          return matchDatePeriod(dStr, slipDateFilter);
        });

        const q = slipSearch.trim().toLowerCase();
        const filteredSlips = dateFilteredSlips.filter((s) => {
          if (slipStatusFilter !== 'all' && s.status !== slipStatusFilter) return false;
          if (!q) return true;
          return (
            String(s.reference || '').toLowerCase().includes(q) ||
            String(s.group_name || '').toLowerCase().includes(q) ||
            String(s.sender_name || '').toLowerCase().includes(q) ||
            String(s.amount || '').toLowerCase().includes(q) ||
            String(s.recipient_name || '').toLowerCase().includes(q) ||
            (Array.isArray(s.matched_order_ids) && s.matched_order_ids.join(' ').toLowerCase().includes(q))
          );
        });

        // Compute USD & KHR totals (exclude duplicate/rejected from valid revenue)
        let totalUsd = 0;
        let totalKhr = 0;
        let verifiedUsd = 0;
        let verifiedKhr = 0;
        let pendingUsd = 0;
        let pendingKhr = 0;
        const groupMap = new Map();

        for (const s of filteredSlips) {
          const st = String(s.status || 'pending');
          const { isKHR, usd, khr } = parseSlipMoney(s);
          if (st !== 'duplicate' && st !== 'rejected') {
            totalUsd += usd;
            totalKhr += khr;
            if (st === 'verified') {
              verifiedUsd += usd;
              verifiedKhr += khr;
            } else {
              pendingUsd += usd;
              pendingKhr += khr;
            }
            const gName = s.group_name || 'Telegram Group';
            const gEntry = groupMap.get(gName) || {
              name: gName,
              count: 0,
              verifiedCount: 0,
              pendingSlipCount: 0,
              usd: 0,
              khr: 0,
              verifiedUsd: 0,
              verifiedKhr: 0,
              orderCount: 0,
              qtySold: 0,
              pendingOrderCount: 0,
              paidOrderCount: 0,
              ordersTotal: 0,
              pendingOrdersTotal: 0,
              lastAt: s.created_at || '',
            };
            gEntry.count += 1;
            if (st === 'verified') {
              gEntry.verifiedCount += 1;
              gEntry.verifiedUsd += usd;
              gEntry.verifiedKhr += khr;
            } else {
              gEntry.pendingSlipCount += 1;
            }
            gEntry.usd += usd;
            gEntry.khr += khr;
            if (s.created_at && (!gEntry.lastAt || s.created_at > gEntry.lastAt)) {
              gEntry.lastAt = s.created_at;
            }
            groupMap.set(gName, gEntry);
          }
        }

        // Merge Telegram Orders into groupMap by group name prefix
        for (const ord of telegramOrders) {
          const stOrd = String(ord.status || 'Pending').toLowerCase();
          if (stOrd === 'cancelled' || stOrd === 'refunded') continue;
          const dStr = ord.created_at ? toKhmerDate(ord.created_at) : '';
          if (!matchDatePeriod(dStr, slipDateFilter)) continue;
          const rawGrp = String(ord.customer_name || 'Telegram Group').replace(/\s*\(#\d+\)\s*$/, '').trim() || 'Telegram Group';
          const matchedKey =
            Array.from(groupMap.keys()).find(
              (k) => k.toLowerCase() === rawGrp.toLowerCase() || k.toLowerCase().includes(rawGrp.toLowerCase()) || rawGrp.toLowerCase().includes(k.toLowerCase())
            ) || rawGrp;
          const gEntry = groupMap.get(matchedKey) || {
            name: matchedKey,
            count: 0,
            verifiedCount: 0,
            pendingSlipCount: 0,
            usd: 0,
            khr: 0,
            verifiedUsd: 0,
            verifiedKhr: 0,
            orderCount: 0,
            qtySold: 0,
            pendingOrderCount: 0,
            paidOrderCount: 0,
            ordersTotal: 0,
            pendingOrdersTotal: 0,
            lastAt: ord.created_at || '',
          };
          gEntry.orderCount += 1;
          gEntry.qtySold += getOrderQty(ord);
          const ordAmt = Number(ord.total_amount || 0);
          if (stOrd === 'pending') {
            gEntry.pendingOrderCount += 1;
            gEntry.pendingOrdersTotal += ordAmt;
          } else {
            gEntry.paidOrderCount += 1;
          }
          gEntry.ordersTotal += ordAmt;
          if (ord.created_at && (!gEntry.lastAt || ord.created_at > gEntry.lastAt)) {
            gEntry.lastAt = ord.created_at;
          }
          groupMap.set(matchedKey, gEntry);
        }

        const combinedUsd = totalUsd + totalKhr / 4100;
        const groupRows = Array.from(groupMap.values()).sort(
          (a, b) => b.usd + b.khr / 4100 + b.ordersTotal - (a.usd + a.khr / 4100 + a.ordersTotal)
        );

        const verifiedCount = dateFilteredSlips.filter((s) => s.status === 'verified').length;
        const pendingCount = dateFilteredSlips.filter((s) => s.status === 'pending').length;
        const dupCount = dateFilteredSlips.filter((s) => s.status === 'duplicate' || s.is_duplicate).length;

        return (
          <div className="space-y-4">
            {/* Period Filter Strip (Applies to All Cards, Group Table & Slips) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: '🌐 ទាំងអស់' },
                  { key: 'today', label: '📅 ថ្ងៃនេះ' },
                  { key: 'yesterday', label: '📆 ម្សិលមិញ' },
                  { key: 'month', label: '🗓️ ខែនេះ' },
                  { key: 'year', label: '📆 ឆ្នាំនេះ' },
                  { key: 'custom', label: '📌 រើសថ្ងៃ' },
                ].map((df) => (
                  <button
                    key={df.key}
                    type="button"
                    onClick={() => setSlipDateFilter(df.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                      slipDateFilter === df.key
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {df.label}
                  </button>
                ))}
                {slipDateFilter === 'custom' && (
                  <input
                    type="date"
                    value={slipCustomDate}
                    onChange={(e) => setSlipCustomDate(e.target.value)}
                    className="px-3 py-1 rounded-xl border border-slate-300 text-xs font-bold"
                  />
                )}
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                បង្ហាញទិន្នន័យតាមកាលបរិច្ឆេទដែលបានជ្រើស
              </span>
            </div>

            {/* Day / Month / Year Full-Option Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { title: '📅 ប្រចាំថ្ងៃនេះ', stats: dayStats, bg: 'from-sky-50 to-indigo-50 border-indigo-200' },
                { title: '🗓️ ប្រចាំខែនេះ', stats: monthStats, bg: 'from-amber-50 to-orange-50 border-orange-200' },
                { title: '📆 ប្រចាំឆ្នាំនេះ', stats: yearStats, bg: 'from-emerald-50 to-teal-50 border-emerald-200' },
              ].map((p) => (
                <div key={p.title} className={`bg-gradient-to-br ${p.bg} border rounded-2xl p-4 space-y-2`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900">{p.title}</span>
                    <span className="text-[11px] font-black bg-white/80 px-2 py-0.5 rounded-full text-slate-700">
                      {p.stats.ordersCount} Orders • {p.stats.qtySold} មុខ/គូ
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div className="bg-white/80 rounded-xl p-2">
                      <div className="text-[10px] font-bold text-slate-500">សរុបលុយ</div>
                      <div className="text-xs font-black text-slate-900">${p.stats.totalMoney.toFixed(2)}</div>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2">
                      <div className="text-[10px] font-bold text-emerald-700">Slip ជោគជ័យ</div>
                      <div className="text-xs font-black text-emerald-700">${p.stats.verifiedSlipUsd.toFixed(2)}</div>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2">
                      <div className="text-[10px] font-bold text-rose-600">លុយជំពាក់</div>
                      <div className="text-xs font-black text-rose-600">${p.stats.debtMoney.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {/* Full Option Money Summary Cards (USD + KHR + Combined) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-4 shadow-sm">
                <div className="text-[11px] font-bold text-emerald-100">💵 សរុបលុយដុល្លារ (USD)</div>
                <div className="text-2xl font-black mt-1">${totalUsd.toFixed(2)}</div>
                <div className="text-[11px] text-emerald-100 mt-1 flex flex-wrap gap-x-3">
                  <span>✅ ត្រឹមត្រូវ: ${verifiedUsd.toFixed(2)}</span>
                  <span>⏳ រង់ចាំ: ${pendingUsd.toFixed(2)}</span>
                </div>
              </div>

              <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-2xl p-4 shadow-sm">
                <div className="text-[11px] font-bold text-blue-100">🇰🇭 សរុបលុយខ្មែរ (KHR)</div>
                <div className="text-2xl font-black mt-1">{Math.round(totalKhr).toLocaleString()}៛</div>
                <div className="text-[11px] text-blue-100 mt-1 flex flex-wrap gap-x-3">
                  <span>✅ ត្រឹមត្រូវ: {Math.round(verifiedKhr).toLocaleString()}៛</span>
                  <span>⏳ រង់ចាំ: {Math.round(pendingKhr).toLocaleString()}៛</span>
                </div>
              </div>

              <div className="bg-gradient-to-br from-slate-800 to-slate-950 text-white rounded-2xl p-4 shadow-sm">
                <div className="text-[11px] font-bold text-slate-300">💰 សរុបរួមទាំងអស់ (អត្រា 4,100៛/$)</div>
                <div className="text-2xl font-black text-amber-400 mt-1">${combinedUsd.toFixed(2)}</div>
                <div className="text-[11px] text-slate-300 mt-1">
                  ≈ {Math.round(combinedUsd * 4100).toLocaleString()}៛ • {filteredSlips.length} Slips
                </div>
              </div>
            </div>

            {/* Count Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500">សរុប Slip (តាមថ្ងៃរើស)</div>
                <div className="text-xl font-black text-slate-900 mt-0.5">{dateFilteredSlips.length}</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
                <div className="text-[11px] font-bold text-emerald-700">✅ បានផ្ទៀងផ្ទាត់</div>
                <div className="text-xl font-black text-emerald-800 mt-0.5">{verifiedCount}</div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5">
                <div className="text-[11px] font-bold text-amber-700">⏳ រង់ចាំពិនិត្យ</div>
                <div className="text-xl font-black text-amber-800 mt-0.5">{pendingCount}</div>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5">
                <div className="text-[11px] font-bold text-rose-700">🚨 Slip ស្ទួន</div>
                <div className="text-xl font-black text-rose-800 mt-0.5">{dupCount}</div>
              </div>
            </div>

            {/* Group Breakdown Table */}
            {groupRows.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800">
                    📊 តារាងសរុបលុយដុល្លារ & លុយខ្មែរតាមគ្រុប Telegram
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500">{groupRows.length} គ្រុប</span>
                    <button
                      type="button"
                      onClick={() => {
                        const headers = [
                          'ឈ្មោះគ្រុប Telegram',
                          'Orders សរុប',
                          'Pending Orders',
                          'Paid Orders',
                          'ទំនិញលក់បាន (មុខ)',
                          'សរុបលុយ Order ($)',
                          'Slips សរុប',
                          'Slips ត្រឹមត្រូវ',
                          'Slips រង់ចាំ',
                          'បង់តាម Slip ជោគជ័យ ($)',
                          'វេរសរុប USD ($)',
                          'វេរសរុប KHR (៛)',
                          'លុយជំពាក់ Pending ($)',
                        ];
                        const rows = groupRows.map((g) => [
                          g.name,
                          g.orderCount,
                          g.pendingOrderCount,
                          g.paidOrderCount,
                          g.qtySold,
                          g.ordersTotal.toFixed(2),
                          g.count,
                          g.verifiedCount,
                          g.pendingSlipCount,
                          (g.verifiedUsd + g.verifiedKhr / 4100).toFixed(2),
                          g.usd.toFixed(2),
                          Math.round(g.khr),
                          g.pendingOrdersTotal.toFixed(2),
                        ]);
                        downloadCsvFile(`telegram-groups-${slipDateFilter}-${todayStr}.csv`, headers, rows);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer shadow-2xs"
                    >
                      📥 Export Excel
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500 font-black">
                      <tr>
                        <th className="px-4 py-2.5">ឈ្មោះគ្រុប Telegram</th>
                        <th className="px-4 py-2.5 text-center">Orders (សរុប/Pending/Paid)</th>
                        <th className="px-4 py-2.5 text-center">ទំនិញលក់បាន</th>
                        <th className="px-4 py-2.5 text-right">សរុបលុយ Order</th>
                        <th className="px-4 py-2.5 text-center">Slips (✅/⏳)</th>
                        <th className="px-4 py-2.5 text-right">បង់តាម Slip ជោគជ័យ</th>
                        <th className="px-4 py-2.5 text-right">វេរសរុប (USD/KHR)</th>
                        <th className="px-4 py-2.5 text-right">លុយជំពាក់ (Pending)</th>
                        <th className="px-4 py-2.5 text-right">សកម្មភាព</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {groupRows.map((g) => {
                        const paidApprox = g.usd + g.khr / 4100;
                        const verifiedApprox = g.verifiedUsd + g.verifiedKhr / 4100;
                        return (
                          <tr key={g.name} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-bold text-slate-800">
                              <button
                                type="button"
                                onClick={() => setSlipSearch(g.name)}
                                className="text-left hover:text-indigo-600 cursor-pointer block"
                                title="ចុចដើម្បី Filter តាមគ្រុបនេះ"
                              >
                                👥 {g.name}
                              </button>
                              {g.lastAt && (
                                <div className="text-[10px] text-slate-400 font-normal">
                                  ថ្មីបំផុត: {new Date(g.lastAt).toLocaleString('km-KH')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-center whitespace-nowrap">
                              <span className="font-black text-slate-800">{g.orderCount}</span>
                              <span className="text-[10px] text-slate-500 ml-1">
                                (<span className="text-amber-700 font-bold">{g.pendingOrderCount}⏳</span> / <span className="text-emerald-700 font-bold">{g.paidOrderCount}✅</span>)
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-center font-black text-indigo-700 whitespace-nowrap">
                              {g.qtySold} មុខ
                            </td>
                            <td className="px-4 py-2.5 text-right font-black text-slate-800 whitespace-nowrap">
                              ${g.ordersTotal.toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-center whitespace-nowrap">
                              <span className="font-black text-slate-800">{g.count}</span>
                              <span className="text-[10px] text-slate-500 ml-1">
                                (<span className="text-emerald-700 font-bold">{g.verifiedCount}✅</span> / <span className="text-amber-700 font-bold">{g.pendingSlipCount}⏳</span>)
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-black text-emerald-700 whitespace-nowrap">
                              ${verifiedApprox.toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold whitespace-nowrap">
                              <div className="text-emerald-700">${g.usd.toFixed(2)}</div>
                              <div className="text-blue-700 text-[10px]">{Math.round(g.khr).toLocaleString()}៛</div>
                            </td>
                            <td className="px-4 py-2.5 text-right font-black whitespace-nowrap">
                              {g.pendingOrdersTotal > 0 ? (
                                <span className="text-rose-600">⚠️ ${g.pendingOrdersTotal.toFixed(2)}</span>
                              ) : (
                                <span className="text-emerald-700">✅ $0.00</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedGroupDetail(g.name)}
                                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-black cursor-pointer"
                              >
                                👁️ មើលលម្អិត
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-slate-100 border-t-2 border-slate-200 font-black text-slate-900">
                      <tr>
                        <td className="px-4 py-2.5">សរុបរួមទាំងអស់ ({groupRows.length} គ្រុប)</td>
                        <td className="px-4 py-2.5 text-center">
                          {groupRows.reduce((s, g) => s + g.orderCount, 0)}
                        </td>
                        <td className="px-4 py-2.5 text-center text-indigo-700">
                          {groupRows.reduce((s, g) => s + g.qtySold, 0)} មុខ
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          ${groupRows.reduce((s, g) => s + g.ordersTotal, 0).toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {groupRows.reduce((s, g) => s + g.count, 0)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-emerald-700">
                          ${groupRows.reduce((s, g) => s + g.verifiedUsd + g.verifiedKhr / 4100, 0).toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          ${totalUsd.toFixed(2)} / {Math.round(totalKhr).toLocaleString()}៛
                        </td>
                        <td className="px-4 py-2.5 text-right text-rose-600">
                          ${groupRows.reduce((s, g) => s + g.pendingOrdersTotal, 0).toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5"></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}

            {/* Date & Search & Status Filter */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: '🌐 ទាំងអស់' },
                  { key: 'today', label: '📅 ថ្ងៃនេះ' },
                  { key: 'yesterday', label: '📆 ម្សិលមិញ' },
                  { key: 'month', label: '🗓️ ខែនេះ' },
                  { key: 'custom', label: '📆 រើសថ្ងៃ' },
                ].map((df) => (
                  <button
                    key={df.key}
                    type="button"
                    onClick={() => setSlipDateFilter(df.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                      slipDateFilter === df.key
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {df.label}
                  </button>
                ))}
                {slipDateFilter === 'custom' && (
                  <input
                    type="date"
                    value={slipCustomDate}
                    onChange={(e) => setSlipCustomDate(e.target.value)}
                    className="px-3 py-1 rounded-xl border border-slate-300 text-xs font-bold"
                  />
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <input
                  type="text"
                  value={slipSearch}
                  onChange={(e) => setSlipSearch(e.target.value)}
                  placeholder="🔍 ស្វែងរកលេខ Ref, ឈ្មោះគ្រុប, អ្នកផ្ញើ, ចំនួនលុយ..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: 'all', label: 'ទាំងអស់' },
                    { key: 'pending', label: '⏳ រង់ចាំ' },
                    { key: 'verified', label: '✅ ត្រឹមត្រូវ' },
                    { key: 'duplicate', label: '🚨 ស្ទួន' },
                    { key: 'rejected', label: '❌ បដិសេធ' },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setSlipStatusFilter(f.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                        slipStatusFilter === f.key
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const headers = [
                        'ថ្ងៃខែ',
                        'ម៉ោង',
                        'គ្រុប Telegram',
                        'អ្នកផ្ញើ',
                        'ចំនួនលុយ',
                        'រូបិយប័ណ្ណ',
                        'លេខ Ref',
                        'ស្ថានភាព',
                        'Matched Orders',
                        'Link រូបភាព Slip',
                      ];
                      const rows = filteredSlips.map((s) => [
                        s.transaction_date || '',
                        s.transaction_time || '',
                        s.group_name || '',
                        s.sender_name || '',
                        s.amount || s.amount_usd || 0,
                        s.currency || 'USD',
                        s.reference || '',
                        s.status || 'pending',
                        Array.isArray(s.matched_order_ids) ? s.matched_order_ids.join('; ') : '',
                        s.image_url || '',
                      ]);
                      downloadCsvFile(`telegram-slips-${slipDateFilter}-${todayStr}.csv`, headers, rows);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-2xs"
                  >
                    📥 Export Slips
                  </button>
                </div>
              </div>
            </div>

            {filteredSlips.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
                <div className="text-4xl">💳</div>
                <div className="text-sm font-black text-slate-700">មិនទាន់មានទិន្នន័យ Slip ពី Telegram ទេ</div>
                <p className="text-xs text-slate-500">
                  ពេលសមាជិកផ្ញើរូប Slip បង់ប្រាក់ចូលគ្រុប Telegram រូបភាព និងលេខ Ref នឹងមកបង្ហាញនៅទីនេះដោយស្វ័យប្រវត្តិ។
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredSlips.map((slip) => (
                  <div
                    key={slip.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col gap-3"
                  >
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => slip.image_url && setLightboxSlip(slip)}
                        className="w-24 h-28 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer hover:opacity-90"
                        title="ចុចមើលរូបភាពធំ"
                      >
                        {slip.image_url ? (
                          <img
                            src={slip.image_url}
                            alt="Slip"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-2xl text-slate-400">🧾</span>
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-base font-black text-slate-900">
                            {slip.amount || `$${Number(slip.amount_usd || 0).toFixed(2)}`}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              slip.status === 'verified'
                                ? 'bg-emerald-100 text-emerald-800'
                                : slip.status === 'duplicate'
                                ? 'bg-rose-100 text-rose-800'
                                : slip.status === 'rejected'
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {slip.status === 'verified'
                              ? '✅ ត្រឹមត្រូវ'
                              : slip.status === 'duplicate'
                              ? '🚨 Slip ស្ទួន'
                              : slip.status === 'rejected'
                              ? '❌ បដិសេធ'
                              : '⏳ រង់ចាំ'}
                          </span>
                        </div>

                        <div className="text-xs font-bold text-slate-700 truncate">
                          👥 {slip.group_name} ({slip.sender_name})
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] font-mono bg-slate-100 px-2 py-1 rounded-lg">
                          <span className="truncate font-bold text-slate-800">
                            Ref: {slip.reference || 'គ្មាន Ref'}
                          </span>
                          {slip.reference && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(slip.reference);
                                if (onNotify) onNotify(`📋 Copy Ref: ${slip.reference}`);
                              }}
                              className="text-indigo-600 hover:text-indigo-800 font-black shrink-0 cursor-pointer"
                              title="Copy Ref"
                            >
                              📋
                            </button>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500">
                          📅 {slip.transaction_date || ''}{' '}
                          {slip.transaction_time || ''}
                          {slip.bank_matched && (
                            <span className="ml-1.5 text-emerald-700 font-black">• 🏦 ធនាគារ Match</span>
                          )}
                        </div>

                        {Array.isArray(slip.matched_order_ids) && slip.matched_order_ids.length > 0 && (
                          <div className="text-[11px] font-bold text-indigo-700 truncate">
                            🔗 Order: {slip.matched_order_ids.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => slip.image_url && setLightboxSlip(slip)}
                        disabled={!slip.image_url}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold cursor-pointer"
                      >
                        🔍 មើលរូបធំ
                      </button>
                      <div className="flex items-center gap-1.5">
                        {slip.status !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => updateSlipStatus(slip.id, 'verified')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                          >
                            ✅ អនុម័ត
                          </button>
                        )}
                        {slip.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => updateSlipStatus(slip.id, 'rejected')}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                          >
                            ❌ បដិសេធ
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ================= TELEGRAM ORDERS TAB ================= */}
      {section === 'orders' && (() => {
        const q = tgOrderSearch.trim().toLowerCase();
        const filteredOrders = telegramOrders.filter((o) => {
          if (!o) return false;
          if (slipDateFilter !== 'all') {
            const dStr = o.created_at ? toKhmerDate(o.created_at) : '';
            if (!matchDatePeriod(dStr, slipDateFilter)) return false;
          }
          const st = String(o.status || 'Pending').toLowerCase();
          if (tgOrderStatusFilter !== 'all' && st !== tgOrderStatusFilter) return false;
          if (!q) return true;
          const itemsStr = Array.isArray(o.items)
            ? o.items.map((i) => `${i?.name || ''} ${i?.sku || ''}`).join(' ')
            : '';
          return (
            String(o.order_id || '').toLowerCase().includes(q) ||
            String(o.customer_name || '').toLowerCase().includes(q) ||
            String(o.phone || '').toLowerCase().includes(q) ||
            String(o.address || '').toLowerCase().includes(q) ||
            itemsStr.toLowerCase().includes(q)
          );
        });

        return (
          <div className="space-y-4">
            {/* Period Filter Strip (Applies to All Cards, Group Table & Slips) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: '🌐 ទាំងអស់' },
                  { key: 'today', label: '📅 ថ្ងៃនេះ' },
                  { key: 'yesterday', label: '📆 ម្សិលមិញ' },
                  { key: 'month', label: '🗓️ ខែនេះ' },
                  { key: 'year', label: '📆 ឆ្នាំនេះ' },
                  { key: 'custom', label: '📌 រើសថ្ងៃ' },
                ].map((df) => (
                  <button
                    key={df.key}
                    type="button"
                    onClick={() => setSlipDateFilter(df.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                      slipDateFilter === df.key
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {df.label}
                  </button>
                ))}
                {slipDateFilter === 'custom' && (
                  <input
                    type="date"
                    value={slipCustomDate}
                    onChange={(e) => setSlipCustomDate(e.target.value)}
                    className="px-3 py-1 rounded-xl border border-slate-300 text-xs font-bold"
                  />
                )}
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                បង្ហាញទិន្នន័យតាមកាលបរិច្ឆេទដែលបានជ្រើស
              </span>
            </div>

            {/* Day / Month / Year Full-Option Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { title: '📅 ប្រចាំថ្ងៃនេះ', stats: dayStats, bg: 'from-sky-50 to-indigo-50 border-indigo-200' },
                { title: '🗓️ ប្រចាំខែនេះ', stats: monthStats, bg: 'from-amber-50 to-orange-50 border-orange-200' },
                { title: '📆 ប្រចាំឆ្នាំនេះ', stats: yearStats, bg: 'from-emerald-50 to-teal-50 border-emerald-200' },
              ].map((p) => (
                <div key={p.title} className={`bg-gradient-to-br ${p.bg} border rounded-2xl p-4 space-y-2`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900">{p.title}</span>
                    <span className="text-[11px] font-black bg-white/80 px-2 py-0.5 rounded-full text-slate-700">
                      {p.stats.ordersCount} Orders • {p.stats.qtySold} មុខ/គូ
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div className="bg-white/80 rounded-xl p-2">
                      <div className="text-[10px] font-bold text-slate-500">សរុបលុយ</div>
                      <div className="text-xs font-black text-slate-900">${p.stats.totalMoney.toFixed(2)}</div>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2">
                      <div className="text-[10px] font-bold text-emerald-700">Slip ជោគជ័យ</div>
                      <div className="text-xs font-black text-emerald-700">${p.stats.verifiedSlipUsd.toFixed(2)}</div>
                    </div>
                    <div className="bg-white/80 rounded-xl p-2">
                      <div className="text-[10px] font-bold text-rose-600">លុយជំពាក់</div>
                      <div className="text-xs font-black text-rose-600">${p.stats.debtMoney.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <input
                type="text"
                value={tgOrderSearch}
                onChange={(e) => setTgOrderSearch(e.target.value)}
                placeholder="🔍 ស្វែងរក Order ID, ឈ្មោះគ្រុប, លេខទូរស័ព្ទ, ទីតាំង, ម៉ូត..."
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'all', label: 'ទាំងអស់' },
                  { key: 'pending', label: '⏳ Pending' },
                  { key: 'paid', label: '✅ Paid' },
                  { key: 'completed', label: '🟢 Completed' },
                  { key: 'cancelled', label: '❌ Cancelled' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setTgOrderStatusFilter(f.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                      tgOrderStatusFilter === f.key
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const headers = [
                      'Order ID',
                      'កាលបរិច្ឆេទ',
                      'គ្រុប / អតិថិជន',
                      'លេខទូរស័ព្ទ',
                      'ទីតាំង',
                      'ទំនិញ',
                      'ថ្លៃបោះដុំ ($)',
                      'តម្លៃលក់ / COD',
                      'ស្ថានភាព',
                    ];
                    const rows = filteredOrders.map((ord) => {
                      const noteStr = String(ord.note || '');
                      const codM = noteStr.match(/COD:\s*\$?([\d.]+)/i);
                      const itemsText = Array.isArray(ord.items)
                        ? ord.items.map((i) => `${i?.name || 'ទំនិញ'} x${i?.quantity || i?.qty || 1}`).join(', ')
                        : '';
                      return [
                        ord.order_id || '',
                        ord.created_at ? new Date(ord.created_at).toLocaleString('km-KH') : '',
                        ord.customer_name || '',
                        ord.phone || '',
                        ord.address || '',
                        itemsText,
                        Number(ord.total_amount || 0).toFixed(2),
                        codM ? `$${Number(codM[1]).toFixed(2)}` : 'អត់ដាក់',
                        ord.status || 'Pending',
                      ];
                    });
                    downloadCsvFile(`telegram-orders-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-2xs"
                >
                  📥 Export Excel
                </button>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
                <div className="text-4xl">📦</div>
                <div className="text-sm font-black text-slate-700">មិនទាន់មាន Order ពី Telegram ទេ</div>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black">
                    <tr>
                      <th className="px-4 py-3">Order ID</th>
                      <th className="px-4 py-3">គ្រុប / អ្នកកុម្ម៉ង់</th>
                      <th className="px-4 py-3">លេខទទួល & ទីតាំង</th>
                      <th className="px-4 py-3">ទំនិញ</th>
                      <th className="px-4 py-3">បោះដុំ / លក់ (COD)</th>
                      <th className="px-4 py-3">ស្ថានភាព</th>
                      <th className="px-4 py-3 text-right">សកម្មភាព</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.map((ord) => {
                      const firstIt = Array.isArray(ord.items) && ord.items[0] ? ord.items[0] : {};
                      const itemCodDisp = String(firstIt.cod_display || '').trim();
                      const noteStr = String(ord.note || '');
                      const codMatch = noteStr.match(/COD:\s*\$?([\d.]+)/i);
                      const noCod = Boolean(firstIt.cod_none) || /COD:\s*NONE/i.test(noteStr);
                      const itemsText = Array.isArray(ord.items)
                        ? ord.items.map((i) => `${i?.name || 'ទំនិញ'} x${i?.quantity || i?.qty || 1}`).join(', ')
                        : '';
                      return (
                        <tr key={ord.id || ord.order_id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                            <div>{ord.order_id}</div>
                            <div className="text-[10px] text-slate-400 font-sans">
                              {ord.created_at ? new Date(ord.created_at).toLocaleString() : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-800">{ord.customer_name}</td>
                          <td className="px-4 py-3">
                            <div className="font-black text-slate-900">{ord.phone || '-'}</div>
                            <div className="text-[11px] text-slate-500 max-w-[200px] truncate">{ord.address || '-'}</div>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-700 max-w-[200px] truncate">{itemsText || '-'}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-black text-emerald-700">
                              បោះដុំ: ${Number(ord.total_amount || 0).toFixed(2)}
                            </div>
                            <div className="text-[11px] font-bold text-slate-500">
                              {itemCodDisp
                                ? `COD: ${itemCodDisp}`
                                : noCod
                                ? 'លក់: អត់ដាក់'
                                : codMatch
                                ? `COD: $${Number(codMatch[1]).toFixed(2)}`
                                : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-black ${
                                String(ord.status).toLowerCase() === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : String(ord.status).toLowerCase() === 'completed'
                                  ? 'bg-blue-100 text-blue-800'
                                  : String(ord.status).toLowerCase() === 'cancelled'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {ord.status || 'Pending'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            {onPrintDeliveryCard && (
                              <button
                                type="button"
                                onClick={() => onPrintDeliveryCard(ord)}
                                className="px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-black cursor-pointer"
                                title="ពិនិត្យ & Print Delivery Card"
                              >
                                🚚 Print
                              </button>
                            )}
                            {String(ord.status).toLowerCase() === 'pending' && (
                              <button
                                type="button"
                                onClick={() => updateTelegramOrderStatus(ord.order_id, 'Paid')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                              >
                                ✅ Paid
                              </button>
                            )}
                            {String(ord.status).toLowerCase() === 'paid' && (
                              <button
                                type="button"
                                onClick={() => updateTelegramOrderStatus(ord.order_id, 'Completed')}
                                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black cursor-pointer"
                              >
                                🟢 ជោគជ័យ
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* ================= BOT SETTINGS TAB ================= */}
      {section === 'settings' && (() => {
        const pendingUnknownCount = unknownTerms.filter((u) => (u?.status || 'pending') === 'pending').length;
        return (
        <div className="space-y-4">
          {/* Clean 4-Tab Navigation consolidating 9 overlapping cards */}
          <div className="bg-white rounded-2xl border border-slate-200 p-2 shadow-xs flex flex-wrap gap-2">
            {[
              { id: 'connect', label: '🔌 ភ្ជាប់ Bot & ធនាគារ', badge: null },
              { id: 'features', label: '⚙️ មុខងារ & ចរិត Bot', badge: null },
              {
                id: 'train',
                label: '🧠 បង្រៀន & ចំណេះដឹង',
                badge: pendingUnknownCount > 0 ? `${pendingUnknownCount} រង់ចាំ` : `${learnedNotes.length}`,
                badgeTone: pendingUnknownCount > 0 ? 'bg-rose-600 text-white' : 'bg-purple-100 text-purple-800',
              },
              { id: 'test', label: '🧪 តេស្តសួរ Jeny (Live)', badge: 'រូបថត ✓', badgeTone: 'bg-emerald-100 text-emerald-800' },
            ].map((t) => {
              const active = settingsSubTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSettingsSubTab(t.id)}
                  className={`flex-1 min-w-[155px] px-3.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer inline-flex items-center justify-center gap-2 ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                        active ? 'bg-white/25 text-white' : t.badgeTone
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

      {settingsSubTab === 'connect' && (
      <>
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={botStatus.checking}
              onClick={() => checkBotConnection(true)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-black shadow-2xs transition cursor-pointer inline-flex items-center gap-1.5"
              title="តេស្ត Bot Token និងផ្ញើសារចូល Group ភ្លាមៗ"
            >
              <span>🧪</span>
              <span>{botStatus.checking ? 'កំពុងតេស្ត...' : 'តេស្តផ្ញើសារចូល Group'}</span>
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-black border border-indigo-200">
              Store Isolation: 100% ដាច់ដោយឡែក
            </span>
          </div>
        </div>

        {(botStatus.online !== null || botStatus.error) && (
          <div
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
              botStatus.online
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                : 'bg-rose-50/80 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-black">
              <span>
                {botStatus.online
                  ? `🟢 Bot កំពុងដំណើរការធម្មតា ${botStatus.botUsername ? `(${botStatus.botUsername})` : ''}`
                  : `🔴 Bot មិនដំណើរការ៖ ${botStatus.error || 'សូមពិនិត្យ Bot Token'}`}
              </span>
              {botStatus.testedAt && (
                <span className="text-[10px] font-bold opacity-75">បានតេស្តម៉ោង {botStatus.testedAt}</span>
              )}
            </div>
            {Array.isArray(botStatus.groups) && botStatus.groups.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {botStatus.groups.map((g) => (
                  <span
                    key={g.id}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                      g.ok
                        ? 'bg-white border-emerald-300 text-emerald-800'
                        : 'bg-white border-rose-300 text-rose-700'
                    }`}
                  >
                    {g.ok ? '✅' : '❌'} {g.title} ({g.id})
                    {g.sentTest ? ' • ផ្ញើសារតេស្តរួច' : g.error ? ` — ${g.error}` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {!isMainStore && (
          <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3.5 space-y-2">
            <div className="text-xs font-black text-amber-950">
              🚀 ការណែនាំភ្ជាប់ Bot ដាច់ដោយឡែកសម្រាប់ហាង &quot;{storeName}&quot; (3 ជំហានងាយៗ)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
              <div
                className={`rounded-lg border px-2.5 py-2 font-bold ${
                  config.telegramBotToken?.trim()
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-200 text-slate-700'
                }`}
              >
                {config.telegramBotToken?.trim() ? '✅' : '1️⃣'} <b>ជំហាន 1៖</b> បង្កើត Bot ផ្ទាល់ខ្លួនពី <code>@BotFather</code> រួច Paste Bot Token ខាងក្រោម
              </div>
              <div
                className={`rounded-lg border px-2.5 py-2 font-bold ${
                  config.allowedGroupIds?.trim()
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-200 text-slate-700'
                }`}
              >
                {config.allowedGroupIds?.trim() ? '✅' : '2️⃣'} <b>ជំហាន 2៖</b> Add Bot ចូល Group → វាយ <code>/groupid</code> → Paste លេខ <code>-100...</code>
              </div>
              <div
                className={`rounded-lg border px-2.5 py-2 font-bold ${
                  config.bankRecipientName?.trim() && config.bankAccountNumbers?.trim()
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-amber-200 text-slate-700'
                }`}
              >
                {config.bankRecipientName?.trim() && config.bankAccountNumbers?.trim() ? '✅' : '3️⃣'} <b>ជំហាន 3៖</b> បំពេញឈ្មោះ & លេខកុងធនាគារហាង រួចចុច <b>រក្សាទុក</b> & <b>តេស្ត</b>!
              </div>
            </div>
            <p className="text-[10px] font-bold text-amber-800">
              🔒 ទិន្នន័យ Order, Slip, ធនាគារ និងស្តុករបស់ហាង &quot;{storeName}&quot; ត្រូវបានញែកដាច់ 100% ពីហាងផ្សេងទាំងអស់!
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-700">
              🤖 Telegram Bot Token ផ្ទាល់ខ្លួនរបស់ហាងនេះ{' '}
              <span className={isMainStore ? 'text-slate-400 font-semibold' : 'text-rose-600 font-black'}>
                {isMainStore ? '(Optional)' : '(ចាំបាច់)'}
              </span>
            </label>
            <div className="flex gap-1.5 mt-1">
              <input
                type={showBotToken ? 'text' : 'password'}
                value={config.telegramBotToken}
                onChange={(e) => setConfig((p) => ({ ...p, telegramBotToken: e.target.value }))}
                placeholder={
                  isMainStore
                    ? '•••••••••••••••••••••••••••••••••••••••••• (Railway Active)'
                    : 'ឧ. 1234567890:AAH... (ពី @BotFather)'
                }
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
            {isMainStore && !config.telegramBotToken && (
              <p className="text-[10px] font-bold text-emerald-700 mt-1">
                ✅ បានភ្ជាប់រួចលើ Railway Server (លាក់ដើម្បីសុវត្ថិភាពពេលបង្រៀន/ថតអេក្រង់!)
              </p>
            )}
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              ✈️ ឈ្មោះ Bot Username <span className="text-slate-400 font-semibold">(Optional)</span>
            </label>
            <input
              type="text"
              value={config.telegramBotUsername || (isMainStore ? (botStatus.botUsername || '@Jeny_order_bot') : '')}
              onChange={(e) => setConfig((p) => ({ ...p, telegramBotUsername: e.target.value }))}
              placeholder="ឧ. @MyStore_Order_Bot"
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-indigo-900"
            />
            {isMainStore && (
              <p className="text-[10px] font-bold text-emerald-700 mt-1">
                ✅ Bot ប្រចាំហាងបង SNA កំពុងសកម្ម!
              </p>
            )}
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">
              💬 Telegram Group IDs របស់ហាងនេះ (បំបែកដោយក្បៀស , ){' '}
              <span className={isMainStore ? 'text-slate-400 font-semibold' : 'text-rose-600 font-black'}>
                {isMainStore ? '(Optional)' : '(ចាំបាច់)'}
              </span>
            </label>
            <input
              type="text"
              value={config.allowedGroupIds}
              onChange={(e) => setConfig((p) => ({ ...p, allowedGroupIds: e.target.value }))}
              placeholder={
                isMainStore
                  ? 'កំពុងភ្ជាប់គ្រប់គ្រុប VIP របស់ហាងបង SNA ដោយស្វ័យប្រវត្តិ'
                  : 'ឧ. -1001234567890, -1009876543210'
              }
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
            />
            {isMainStore && !config.allowedGroupIds && (
              <p className="text-[10px] font-bold text-emerald-700 mt-1">
                ✅ កំពុងស្ដាប់គ្រប់គ្រុប VIP សកម្ម ({new Set((telegramOrders || []).map((o) => o?.chatId || o?.groupId).filter(Boolean)).size || 'ទាំងអស់'} គ្រុប)
              </p>
            )}
            <p className="text-[10px] text-slate-500 mt-1">
              💡 វាយ <code className="bg-slate-100 px-1 rounded font-bold">/groupid</code> ក្នុង Group Telegram របស់អ្នក នោះ Bot នឹងប្រាប់លេខ Group ID ភ្លាម!
            </p>
          </div>

          <div>
            {(() => {
              const keyCount = String(config.geminiApiKey || '')
                .split(/[\s,;]+/)
                .map((k) => k.trim())
                .filter((k) => k.length >= 10).length;
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700">
                      🔑 Gemini API Keys ផ្ទាល់ខ្លួន{' '}
                      <span className="text-slate-400 font-semibold">(ដាក់បានច្រើន Key • 1 បន្ទាត់/Key)</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      {keyCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                          🔑 {keyCount} {keyCount === 1 ? 'Key' : 'Keys'}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowGeminiKeys((s) => !s)}
                        className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-bold cursor-pointer"
                      >
                        {showGeminiKeys ? '🙈 លាក់' : '👁️ មើល'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={keyCount >= 2 || showGeminiKeys ? 3 : 2}
                    value={config.geminiApiKey}
                    onChange={(e) => setConfig((p) => ({ ...p, geminiApiKey: e.target.value }))}
                    placeholder={
                      isMainStore
                        ? 'ដាក់ Key បន្ថែម ១ បន្ទាត់ = ១ Key (បើទុកទទេ ប្រើ Key កណ្ដាលលើ Railway)'
                        : 'AIzaSy...\nAIzaSy... (ដាក់បាន 2, 3, 5+ Keys — ការពារជាប់ Limit 429!)'
                    }
                    style={showGeminiKeys ? undefined : { WebkitTextSecurity: 'disc' }}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono leading-relaxed"
                  />
                  {keyCount > 0 ? (
                    <p className="text-[10px] font-bold text-emerald-700 mt-1">
                      🔄 បើ Key ណាមួយអស់ Quota (`429`) ប្រព័ន្ធនឹងប្ដូរទៅ Key បន្ទាប់ដោយស្វ័យប្រវត្តិ ({keyCount} Keys)!
                    </p>
                  ) : isMainStore ? (
                    <p className="text-[10px] font-bold text-emerald-700 mt-1">
                      ✅ កំពុងប្រើ Gemini AI Key កណ្ដាលលើ Railway (អាចដាក់ Key បន្ថែម 2–5 Keys នៅទីនេះបាន!)
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-500 mt-1">
                      💡 ណែនាំដាក់ <b>2–3 Keys</b> (១ បន្ទាត់ = ១ Key ឬខណ្ឌដោយក្បៀស <code>,</code>) ដើម្បីកុំឱ្យជាប់ <code>429</code>!
                    </p>
                  )}
                </>
              );
            })()}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="text-xs font-black text-slate-800">
            🏦 គណនីធនាគារទទួលលុយរបស់ហាង &quot;{storeName}&quot; (សម្រាប់ផ្ទៀងផ្ទាត់ Slip ផ្ទាល់ខ្លួន)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-700">
                ឈ្មោះម្ចាស់គណនីធនាគារ (Recipient Name){' '}
                <span className="text-rose-600 font-black">(ចាំបាច់)</span>
              </label>
              <input
                type="text"
                value={config.bankRecipientName || ''}
                onChange={(e) => setConfig((p) => ({ ...p, bankRecipientName: e.target.value }))}
                placeholder="ឧ. SOK DARA (ឈ្មោះលើ Slip ABA / ACLEDA / Wing)"
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold uppercase"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                💡 Bot នឹងផ្ទៀងផ្ទាត់ Slip ថាវេរចូលឈ្មោះគណនីនេះឬអត់ (ការពារ Slip ក្លែងក្លាយ ឬវេរខុសឈ្មោះ)។
              </p>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700">
                💳 លេខកុងធនាគារហាង ABA / ACLEDA / Wing (បំបែកដោយក្បៀស , )
              </label>
              <input
                type="text"
                value={config.bankAccountNumbers || ''}
                onChange={(e) => setConfig((p) => ({ ...p, bankAccountNumbers: e.target.value }))}
                placeholder="ឧ. 001234567, 012345678"
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                💡 ប្រើសម្រាប់ផ្ទៀងលេខគណនីអ្នកទទួលលើ Slip ដោយស្វ័យប្រវត្តិ (ដាច់ដោយឡែកតាមហាង ១០០%)។
              </p>
            </div>
          </div>
        </div>
        <div className="pt-2 flex justify-end border-t border-indigo-100">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black shadow cursor-pointer"
          >
            {saving ? '⏳ កំពុងរក្សាទុក...' : `💾 រក្សាទុកការតភ្ជាប់ & ធនាគារ`}
          </button>
        </div>
      </div>
      </>
      )}

      {settingsSubTab === 'features' && (
      <>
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
            {
              key: 'enableDailySummary',
              title: '🕕 សរុបបញ្ជីលុយប្រចាំថ្ងៃស្វ័យប្រវត្តិក្នុងគ្រុប',
              desc: 'ដល់ម៉ោងកំណត់ Jeny ផ្ញើសារសរុប Order, ទំនិញ, ថ្លៃបោះដុំ, Slip និងលុយនៅខ្វះចូលគ្រុបនីមួយៗ',
            },
            {
              key: 'enablePaymentReminder',
              title: '⏰ រំលឹកម៉ូយភ្លេចវេរលុយស្វ័យប្រវត្តិ (Auto Payment Reminder)',
              desc: 'បើ Order នៅ Pending លើសម៉ោងកំណត់មិនទាន់មាន Slip Jeny នឹងរំលឹកដោយសុភាពក្នុងគ្រុប',
            },
            {
              key: 'enableUnknownTermAlerts',
              title: '🤔 ផ្ញើពាក្យពិបាក / មិនយល់មក Telegram ម្ចាស់ហាង (Reply-to-Teach)',
              desc: 'ពេល Jeny ជួបពាក្យកាត់/ពាក្យថ្មីមិនយល់ នឹង DM សួរម្ចាស់ហាង — គ្រាន់តែ Reply សារដើម្បី Upgrade Jeny ភ្លាម',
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
          {config.enableDailySummary !== false && (
            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 bg-indigo-50/70 p-3 rounded-xl border border-indigo-200">
              <div>
                <div className="text-xs font-black text-indigo-950">⏰ ម៉ោងផ្ញើសរុបបញ្ជីប្រចាំថ្ងៃ (ម៉ោងភ្នំពេញ)</div>
                <div className="text-[11px] text-indigo-700">
                  បងក៏អាចវាយពាក្យ <code>Jeny សរុបប្រចាំថ្ងៃ</code> ឬ <code>/summary</code> ក្នុងគ្រុបដើម្បីសរុបភ្លាមៗបានគ្រប់ពេលដែរ។
                </div>
              </div>
              <input
                type="time"
                value={config.dailySummaryTime || '18:00'}
                onChange={(e) => setConfig((p) => ({ ...p, dailySummaryTime: e.target.value }))}
                className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-xs font-black"
              />
            </div>
          )}
          {config.enablePaymentReminder !== false && (
            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 bg-amber-50/70 p-3 rounded-xl border border-amber-200">
              <div>
                <div className="text-xs font-black text-amber-950">⏳ រយៈពេលរង់ចាំមុននឹងរំលឹកម៉ូយ (ម៉ោង)</div>
                <div className="text-[11px] text-amber-800">
                  ដំណើរការចន្លោះម៉ោង 8:00 ព្រឹក – 9:30 យប់។ បងក៏អាចវាយ <code>Jeny រំលឹកលុយ</code> ឬ <code>/remind</code> ក្នុងគ្រុបបានដែរ។
                </div>
              </div>
              <select
                value={Number(config.paymentReminderHours) || 2}
                onChange={(e) => setConfig((p) => ({ ...p, paymentReminderHours: Number(e.target.value) || 2 }))}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-black"
              >
                <option value={1}>1 ម៉ោង</option>
                <option value={2}>2 ម៉ោង (Recommended)</option>
                <option value={3}>3 ម៉ោង</option>
                <option value={4}>4 ម៉ោង</option>
              </select>
            </div>
          )}
          {config.enableUnknownTermAlerts !== false && (
            <div className="md:col-span-2 bg-fuchsia-50/70 p-3 rounded-xl border border-fuchsia-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[220px]">
                  <div className="text-xs font-black text-fuchsia-950">👑 Boss Telegram Chat ID (សម្រាប់ទទួល DM ពាក្យពិបាក)</div>
                  <div className="text-[11px] text-fuchsia-800">
                    បើក Chat ផ្ទាល់ជាមួយ Bot ហើយផ្ញើ <code>/id</code> ដើម្បីទទួលលេខ Chat ID ផ្ទាល់ខ្លួនរបស់បង (ទុកទំនេរក៏បានសម្រាប់ហាង @sengsoveasna)។
                  </div>
                </div>
                <input
                  type="text"
                  value={config.bossTelegramChatId || ''}
                  onChange={(e) => setConfig((p) => ({ ...p, bossTelegramChatId: e.target.value }))}
                  placeholder="ឧ. 123456789"
                  className="w-48 px-3 py-1.5 rounded-lg border border-fuchsia-300 bg-white text-xs font-mono font-bold"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-fuchsia-200/70 pt-2.5">
                <div className="flex-1 min-w-[220px]">
                  <div className="text-xs font-black text-fuchsia-950">📬 របៀបផ្ញើពាក្យមិនយល់មក Telegram</div>
                  <div className="text-[11px] text-fuchsia-800">
                    ជ្រើសរវាង <b>សង្ខេបប្រចាំថ្ងៃតាមម៉ោងកំណត់</b> (កុំរំខានពេញមួយថ្ងៃ — ផ្ញើ <code>/unknown</code> ដើម្បីទាញមើលភ្លាមៗបាន) ឬ <b>DM ភ្លាមៗ</b>។
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={config.unknownTermNotifyMode === 'instant' ? 'instant' : 'digest'}
                    onChange={(e) => setConfig((p) => ({ ...p, unknownTermNotifyMode: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg border border-fuchsia-300 bg-white text-xs font-black"
                  >
                    <option value="digest">📚 សង្ខេបប្រចាំថ្ងៃ (Recommended)</option>
                    <option value="instant">⚡ DM ភ្លាមៗ</option>
                  </select>
                  {config.unknownTermNotifyMode !== 'instant' && (
                    <input
                      type="time"
                      value={config.unknownTermDigestTime || '20:00'}
                      onChange={(e) => setConfig((p) => ({ ...p, unknownTermDigestTime: e.target.value }))}
                      className="px-3 py-1.5 rounded-lg border border-fuchsia-300 bg-white text-xs font-black"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 bg-purple-50/70 p-3 rounded-xl border border-purple-200">
            <div>
              <div className="text-xs font-black text-purple-950">🎙️ របៀបឆ្លើយរបស់ Jeny ពេលនិយាយលេង / សួរសំណួរ</div>
              <div className="text-[11px] text-purple-800">
                ប្ដូរបានតាមចិត្តរវាង សំឡេងសុទ្ធ, សំឡេង + អក្សរ, ឬ អក្សរសុទ្ធ។
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'voice_only', label: '🔊 សំឡេងសុទ្ធ' },
                { key: 'voice_and_text', label: '🔊+💬 សំឡេង & អក្សរ' },
                { key: 'text_only', label: '💬 អក្សរសុទ្ធ' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, replyMode: m.key }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black border transition cursor-pointer ${
                    (config.replyMode || 'voice_only') === m.key
                      ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                      : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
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

          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 space-y-2">
            <div className="text-xs font-black text-indigo-900">
              📋 បញ្ជីពាក្យបញ្ជាខ្លីៗ (Quick Commands Cheat-Sheet)៖
            </div>
            <div className="space-y-1.5">
              {[
                { cmd: '/groupid', desc: 'មើលលេខ Group ID សម្រាប់យកមកភ្ជាប់ហាង' },
                { cmd: 'ផុសម៉ូតថ្មី B-220 តម្លៃ $12 Size 39-44', desc: 'ផ្ញើរូប+ពាក្យនេះឱ្យ Jeny បាញ់ចូលគ្រុប VIP ទាំងអស់' },
                { cmd: '/remind', desc: 'រំលឹកម៉ូយក្នុងគ្រុបដែលនៅរង់ចាំវេរលុយ' },
                { cmd: '/summary', desc: 'សរុបបញ្ជីលក់ & Slip ប្រចាំថ្ងៃក្នុងគ្រុបភ្លាមៗ' },
                { cmd: '/setnum 15', desc: 'កំណត់លេខរៀង Order ឱ្យរាប់ចាប់ពី #16 ទៅ' },
                { cmd: 'Jeny មានម៉ូតអីខ្លះនៅសល់ Size 42?', desc: 'សួររកម៉ូតតាម Size + ផ្ញើរូបភាព & ស្តុកពិត' },
              ].map((item) => (
                <div
                  key={item.cmd}
                  className="flex flex-wrap items-center justify-between gap-2 bg-white/90 border border-indigo-100 rounded-lg px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <code className="bg-indigo-100/70 text-indigo-950 px-1.5 py-0.5 rounded font-mono font-bold">
                      {item.cmd}
                    </code>
                    <span className="text-indigo-800 ml-1.5">— {item.desc}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(item.cmd).then(() => {
                        onNotify?.(`📋 បាន Copy: "${item.cmd}"`);
                      });
                    }}
                    className="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black cursor-pointer shrink-0 transition"
                  >
                    📋 Copy
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black shadow cursor-pointer"
        >
          {saving ? '⏳ កំពុងរក្សាទុក...' : `💾 រក្សាទុកការកំណត់មុខងារ & ចរិត Bot`}
        </button>
      </div>
      </>
      )}

      {settingsSubTab === 'test' && (
      <>
      {/* 🧪 Live Preview Chat Simulator (Dry-Run + Full Photo Support) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!simDragOver) setSimDragOver(true);
        }}
        onDragLeave={() => setSimDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSimDragOver(false);
          if (e.dataTransfer?.files?.length) addSimImageFiles(e.dataTransfer.files);
        }}
        className={`bg-white rounded-2xl border p-5 shadow-xs space-y-3 transition ${
          simDragOver ? 'border-emerald-500 ring-2 ring-emerald-200 bg-emerald-50/30' : 'border-emerald-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              🧪 ប្រអប់តេស្តឆ្លើយតបរបស់ Bot មុនដាក់ប្រើពិត (Live Preview Chat)
            </h3>
            <p className="text-[11px] text-slate-500">
              សាកវាយសំណួរ, Upload/Paste (`Ctrl+V`) ឬ Drag & Drop រូបស្បែកជើង, Screenshot Chat ឬ Slip ធនាគារ (មិនកត់ចូលប្រព័ន្ធពិតទេ)
            </p>
          </div>
          {(simHistory.length > 0 || simImages.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setSimHistory([]);
                setSimImages([]);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
            >
              🗑️ សម្អាត
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            'B-189 មាន Size 42 អត់?',
            'ដឹកទៅខេត្តប៉ុន្មានថ្ងៃបាន?',
            '0716429544 Size 42 បឹងស្នោ $15',
            'តម្លៃបោះដុំប៉ុន្មាន?',
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={simLoading}
              onClick={() => runBotSimulation(sample)}
              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-[11px] font-bold cursor-pointer transition"
            >
              ⚡ {sample}
            </button>
          ))}
        </div>

        {simHistory.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 max-h-80 overflow-y-auto">
            {simHistory.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                  }`}
                >
                  {m.role === 'bot' && (
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="font-black text-[10px] text-emerald-700">🤖 {config.botName || 'Jeny'}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          m.type === 'order'
                            ? 'bg-blue-100 text-blue-700'
                            : m.type === 'payment'
                            ? 'bg-emerald-100 text-emerald-700'
                            : m.type === 'error'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {m.type}
                      </span>
                    </div>
                  )}
                  {Array.isArray(m.images) && m.images.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-1.5">
                      {m.images.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt={`upload-${i + 1}`}
                          className="w-20 h-20 object-cover rounded-lg border border-white/30 shadow-xs"
                        />
                      ))}
                    </div>
                  )}
                  {m.text}
                </div>
              </div>
            ))}
            {simLoading && (
              <div className="text-[11px] font-bold text-slate-400">⏳ {config.botName || 'Jeny'} កំពុងពិនិត្យ & គិតចម្លើយ...</div>
            )}
          </div>
        )}

        {simImages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            {simImages.map((img, i) => (
              <div key={i} className="relative group">
                <img
                  src={img.previewUrl}
                  alt={`preview-${i + 1}`}
                  className="w-16 h-16 object-cover rounded-lg border border-emerald-300 shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setSimImages((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black flex items-center justify-center shadow cursor-pointer"
                  title="លុបរូបនេះ"
                >
                  ×
                </button>
              </div>
            ))}
            <span className="text-[11px] font-bold text-emerald-800 ml-1">
              📸 {simImages.length}/4 រូប (អាចវាយសំណួរ ឬចុចតេស្តភ្លាមបាន!)
            </span>
          </div>
        )}

        <div className="flex gap-2 items-center">
          <input
            ref={simFileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addSimImageFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={simLoading || simImages.length >= 4}
            onClick={() => simFileInputRef.current?.click()}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 disabled:opacity-50 text-slate-700 text-xs font-black cursor-pointer transition shrink-0"
            title="Upload រូបថត (អតិបរមា 4 រូប)"
          >
            📷 រូបថត{simImages.length > 0 ? ` (${simImages.length})` : ''}
          </button>
          <input
            type="text"
            value={simInput}
            onChange={(e) => setSimInput(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const imgFiles = [];
              for (const it of items) {
                if (it.kind === 'file' && it.type.startsWith('image/')) {
                  const f = it.getAsFile();
                  if (f) imgFiles.push(f);
                }
              }
              if (imgFiles.length > 0) {
                addSimImageFiles(imgFiles);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runBotSimulation();
            }}
            placeholder={
              simImages.length > 0
                ? 'សរសេរសំណួរអំពីរូបនេះ ឬចុច តេស្តឆ្លើយ ភ្លាម...'
                : 'វាយសំណួរ ឬ Ctrl+V / ទម្លាក់រូបថតនៅទីនេះ (ឧ. B-189 មាន Size 42 អត់?)...'
            }
            className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:border-emerald-500 outline-none"
          />
          <button
            type="button"
            disabled={simLoading || (!simInput.trim() && simImages.length === 0)}
            onClick={() => runBotSimulation()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer transition shrink-0"
          >
            {simLoading ? '⏳...' : '🚀 តេស្តឆ្លើយ'}
          </button>
        </div>
      </div>
      </>
      )}

      {settingsSubTab === 'train' && (
      <div className="space-y-4">
        {/* Inner Pill Tabs grouping all 4 training/knowledge cards cleanly */}
        <div className="bg-purple-50/70 rounded-2xl border border-purple-200 p-2 flex flex-wrap gap-2">
          {[
            {
              id: 'pending',
              label: `❓ រង់ចាំបង្រៀន`,
              count: pendingUnknownCount,
              tone: 'bg-rose-600 text-white',
            },
            {
              id: 'rules',
              label: `🧠 ច្បាប់ & ពាក្យកាត់ហាង`,
              count: learnedNotes.length,
              tone: 'bg-purple-600 text-white',
            },
            {
              id: 'policy',
              label: `📘 គោលការណ៍ & គំរូ Q&A`,
              count: config.trainingExamples.length,
              tone: 'bg-blue-600 text-white',
            },
            {
              id: 'global',
              label: `🌐 ពាក្យកាត់រួម (Global)`,
              count: globalKnowledge.length,
              tone: 'bg-sky-600 text-white',
            },
          ].map((pt) => {
            const active = trainSubTab === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                onClick={() => setTrainSubTab(pt.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-slate-900 border-2 border-purple-400 shadow-xs'
                    : 'bg-white/60 hover:bg-white text-slate-600 border border-purple-100'
                }`}
              >
                <span>{pt.label}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${active || pt.id === 'pending' && pt.count > 0 ? pt.tone : 'bg-slate-200 text-slate-700'}`}>
                  {pt.count}
                </span>
              </button>
            );
          })}
        </div>

      {trainSubTab === 'policy' && (
      <div className="space-y-4">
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
      )}

      {trainSubTab === 'pending' && (
      <>
      {/* ❓ Unknown Terms / Owner Upgrade Queue Card */}
      <div className="bg-white rounded-2xl border border-amber-200 p-5 shadow-xs space-y-3">
        {(() => {
          const pendingCount = unknownTerms.filter((u) => (u?.status || 'pending') === 'pending').length;
          const taughtCount = unknownTerms.filter((u) => u?.status === 'taught').length;
          const dismissedCount = unknownTerms.filter((u) => u?.status === 'dismissed').length;
          const visibleTerms = unknownTerms.filter((u) => {
            const st = u?.status || 'pending';
            if (unknownFilter === 'all') return true;
            return st === unknownFilter;
          });
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-2.5">
                <div>
                  <h3 className="text-sm font-black text-amber-950 flex items-center gap-2">
                    <span>❓ ពាក្យពិបាក &amp; សំណួរដែល {config.botName || 'Jeny'} មិនទាន់យល់</span>
                    {pendingCount > 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white">
                        {pendingCount} រង់ចាំ
                      </span>
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Jeny នឹងប្រមូលពាក្យកាត់ ពាក្យស្លែង ឬសំណួរមិនច្បាស់ដាក់ទីនេះ (និង DM ទៅ Telegram ម្ចាស់ហាង) — បងអាចវាយអត្ថន័យបង្រៀននៅទីនេះ ឬ Reply លើ Telegram ផ្ទាល់ដើម្បី Upgrade Jeny ភ្លាមៗ!
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  {[
                    { key: 'pending', label: `រង់ចាំ (${pendingCount})` },
                    { key: 'taught', label: `បានបង្រៀន (${taughtCount})` },
                    { key: 'dismissed', label: `បានរំលង (${dismissedCount})` },
                    { key: 'all', label: `ទាំងអស់ (${unknownTerms.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setUnknownFilter(tab.key)}
                      className={`px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                        unknownFilter === tab.key
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {visibleTerms.length === 0 ? (
                <div className="text-xs text-slate-500 italic py-2">
                  {unknownFilter === 'pending'
                    ? '🎉 អត់មានពាក្យពិបាករង់ចាំទេ! Jeny យល់សារភ្ញៀវបានល្អណាស់ — ពេលជួបពាក្យថ្មីមិនយល់ វានឹងបង្ហាញនៅទីនេះដោយស្វ័យប្រវត្តិ។'
                    : 'មិនទាន់មានទិន្នន័យក្នុងប្រភេទនេះនៅឡើយទេ។'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleTerms.map((item) => {
                    const st = item?.status || 'pending';
                    const isSaving = teachSavingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3 space-y-2 ${
                          st === 'taught'
                            ? 'bg-emerald-50/60 border-emerald-200'
                            : st === 'dismissed'
                            ? 'bg-slate-50 border-slate-200 opacity-75'
                            : 'bg-amber-50/60 border-amber-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black text-slate-900">“{item.term}”</span>
                              <span
                                className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                                  st === 'taught'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : st === 'dismissed'
                                    ? 'bg-slate-200 text-slate-700'
                                    : 'bg-amber-200 text-amber-900'
                                }`}
                              >
                                {st === 'taught' ? '✅ បានបង្រៀន' : st === 'dismissed' ? '⏭️ បានរំលង' : '⏳ រង់ចាំបង្រៀន'}
                              </span>
                              {item.group_name && (
                                <span className="text-[10px] text-slate-500">👥 {item.group_name}</span>
                              )}
                              {item.created_at && (
                                <span className="text-[10px] text-slate-400">
                                  {new Date(item.created_at).toLocaleString('km-KH', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              )}
                            </div>
                            {item.reason && (
                              <div className="text-[11px] text-amber-900">💡 {item.reason}</div>
                            )}
                            {item.snippet && item.snippet !== item.term && (
                              <div className="text-[11px] text-slate-600">💬 សារដើម៖ “{item.snippet}”</div>
                            )}
                            {st === 'taught' && item.owner_answer && (
                              <div className="text-[11px] font-bold text-emerald-800 pt-0.5">
                                🎓 ចម្លើយម្ចាស់ហាង៖ {item.owner_answer}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteUnknownTerm(item.id)}
                            className="text-rose-600 hover:bg-rose-100 px-2 py-1 rounded-lg text-xs cursor-pointer shrink-0"
                            title="លុបចេញ"
                          >
                            🗑️
                          </button>
                        </div>

                        {st !== 'taught' && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                value={teachDrafts[item.id] || ''}
                                onChange={(e) => setTeachDrafts((p) => ({ ...p, [item.id]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !isSaving) handleTeachUnknownTerm(item);
                                }}
                                placeholder={`វាយអត្ថន័យ ឬចម្លើយត្រូវសម្រាប់ "${item.term}"...`}
                                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-medium"
                              />
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleTeachUnknownTerm(item)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-black cursor-pointer"
                              >
                                {isSaving ? '⏳ កំពុងរក្សាទុក...' : `💾 បង្រៀន & Upgrade ${config.botName || 'Jeny'}`}
                              </button>
                              {st === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleDismissUnknownTerm(item.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  ⏭️ រំលង
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-4">
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(teachAsExample[item.id])}
                                  onChange={(e) =>
                                    setTeachAsExample((p) => ({ ...p, [item.id]: e.target.checked }))
                                  }
                                  className="accent-emerald-600"
                                />
                                <span>បន្ថែមជា Example Q&amp;A ក្នុង Training Examples ផង</span>
                              </label>
                              {isMainStore && (
                                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(teachAsGlobal[item.id])}
                                    onChange={(e) =>
                                      setTeachAsGlobal((p) => ({ ...p, [item.id]: e.target.checked }))
                                    }
                                    className="accent-sky-600"
                                  />
                                  <span>🌐 ចែករំលែកគ្រប់ហាងផង (Global)</span>
                                </label>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </div>
      </>
      )}

      {trainSubTab === 'rules' && (
      <>
      {/* 🧠 Self-Learned Insights Card */}
      <div className="bg-white rounded-2xl border border-purple-200 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-purple-100 pb-2.5">
          <div>
            <h3 className="text-sm font-black text-purple-950">
              🧠 ចំណេះដឹងដែល {config.botName || 'Jeny'} បានសិក្សាដោយខ្លួនឯង ({learnedNotes.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              ម្ចាស់ហាងអាច <b>បន្ថែម / កែប្រែ / លុប</b> ពាក្យកាត់ និងក្បួនប្រចាំហាងខ្លួនឯងបានភ្លាមៗនៅទីនេះ — {config.botName || 'Jeny'} នឹងចងចាំ និងប្រើសម្រាប់តែហាងនេះប៉ុណ្ណោះ!
            </p>
          </div>
        </div>

        {/* ➕ Add Custom Rule / Word for This Store */}
        <div className="space-y-2 bg-purple-50/40 border border-purple-100 rounded-xl p-3">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newLearnedNote}
              onChange={(e) => setNewLearnedNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !savingLearnedNote) handleAddLearnedNote();
              }}
              placeholder="ឧ. កែ46 = ប្ដូរទំហំពីលេខចាស់ទៅ 46 ឬ 15$+2$ដឹក = ទំនិញ $15 + សេវាដឹក $2"
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-purple-300 bg-white text-xs font-medium"
            />
            <button
              type="button"
              disabled={savingLearnedNote || !String(newLearnedNote || '').trim()}
              onClick={handleAddLearnedNote}
              className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-xs font-black cursor-pointer"
            >
              {savingLearnedNote ? '⏳ កំពុងរក្សាទុក...' : '➕ បន្ថែមពាក្យ/ច្បាប់'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-purple-800">✨ គំរូរហ័ស៖</span>
            {LEARNED_NOTE_TEMPLATES.map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setNewLearnedNote(tpl)}
                className="text-[11px] font-bold text-purple-900 bg-white hover:bg-purple-100 border border-purple-200 rounded-lg px-2 py-0.5 cursor-pointer transition"
                title="ចុចដើម្បីដាក់ចូលប្រអប់ខាងលើ រួចកែតាមហាងរបស់បង"
              >
                + {tpl}
              </button>
            ))}
          </div>
        </div>

        {learnedNotes.length === 0 ? (
          <div className="text-xs text-slate-500 italic py-2">
            មិនទាន់មានចំណេះដឹងថ្មីនៅឡើយទេ — បងអាចវាយបន្ថែមខាងលើ ឬចាំ Jeny សិក្សាដោយស្វ័យប្រវត្តិពេលមានសារអតិថិជនចូលក្នុងគ្រុប។
          </div>
        ) : (
          <div className="space-y-1.5">
            {learnedNotes.map((note, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 bg-purple-50/70 border border-purple-100 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
              >
                {editingLearnedIdx === idx ? (
                  <div className="flex-1 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={editingLearnedText}
                      onChange={(e) => setEditingLearnedText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !savingLearnedNote) handleSaveEditLearnedNote(idx);
                        if (e.key === 'Escape') {
                          setEditingLearnedIdx(-1);
                          setEditingLearnedText('');
                        }
                      }}
                      className="flex-1 min-w-[200px] px-2.5 py-1 rounded-lg border border-purple-400 bg-white text-xs font-medium"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={savingLearnedNote || !String(editingLearnedText || '').trim()}
                      onClick={() => handleSaveEditLearnedNote(idx)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-black cursor-pointer shrink-0"
                    >
                      💾 រក្សាទុក
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLearnedIdx(-1);
                        setEditingLearnedText('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
                    >
                      បោះបង់
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="flex-1 break-words">• {note}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLearnedIdx(idx);
                          setEditingLearnedText(note);
                        }}
                        className="text-purple-700 hover:bg-purple-100 px-2 py-1 rounded-lg text-xs cursor-pointer"
                        title="កែប្រែចំណុចនេះ"
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLearnedNote(idx)}
                        className="text-rose-600 hover:bg-rose-100 px-2 py-1 rounded-lg text-xs cursor-pointer"
                        title="លុបចំណុចនេះ"
                      >
                        🗑️
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}

      {trainSubTab === 'global' && (
      <>
      {/* 🌐 Shared Global Khmer Knowledge Card */}
      <div className="bg-white rounded-2xl border border-sky-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-2.5">
          <div>
            <h3 className="text-sm font-black text-sky-950">
              🌐 ចំណេះដឹងពាក្យកាត់ខ្មែររួម (ចែករំលែកគ្រប់ហាងទាំងអស់) ({globalKnowledge.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              ពាក្យកាត់ខេត្ត ទីតាំង និងពាក្យស្លែងខ្មែរទូទៅដែលមេបង្រៀននៅទីនេះ (ឬផ្ញើ <code>/global បត = បាត់ដំបង</code> លើ Telegram) នឹងធ្វើឱ្យ Jeny <b>គ្រប់ហាងទាំងអស់</b> ឆ្លាតដូចគ្នាភ្លាម! (Jeny ក៏មានវចនានុក្រមខេត្ត-ក្រុងខ្មែរ 24 មុខជាស្រេច)
            </p>
          </div>
        </div>
        {isMainStore && (
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newGlobalTerm}
              onChange={(e) => setNewGlobalTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !savingGlobal) handleAddGlobalKnowledge();
              }}
              placeholder="ឧ. បត = ខេត្តបាត់ដំបង, កដ = ខេត្តកណ្តាល..."
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-sky-300 bg-white text-xs font-medium"
            />
            <button
              type="button"
              disabled={savingGlobal}
              onClick={handleAddGlobalKnowledge}
              className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-black cursor-pointer"
            >
              {savingGlobal ? '⏳ កំពុងរក្សាទុក...' : '➕ បន្ថែមចំណេះដឹងរួម'}
            </button>
          </div>
        )}
        {globalKnowledge.length === 0 ? (
          <div className="text-xs text-slate-500 italic py-1">
            មិនទាន់មានពាក្យកាត់បន្ថែមពីមេនៅឡើយទេ — ប្រព័ន្ធកំពុងប្រើវចនានុក្រមខេត្ត-ក្រុងខ្មែរ 24 មុខដែលដាក់ស្រាប់!
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {globalKnowledge.map((g, idx) => (
              <div
                key={idx}
                className="inline-flex items-center gap-1.5 bg-sky-50 border border-sky-200 rounded-xl px-2.5 py-1 text-xs font-bold text-sky-950"
              >
                <span>🌐 {g}</span>
                {isMainStore && (
                  <button
                    type="button"
                    onClick={() => handleDeleteGlobalKnowledge(idx)}
                    className="text-rose-500 hover:text-rose-700 cursor-pointer text-[11px] font-black"
                    title="លុប"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}
      </div>
      )}
        </div>
        );
      })()}

      {/* Group Detail Modal */}
      {selectedGroupDetail && (() => {
        const gLower = selectedGroupDetail.toLowerCase();
        const allGSlips = telegramSlips.filter((s) =>
          String(s.group_name || '').toLowerCase().includes(gLower) ||
          gLower.includes(String(s.group_name || '').toLowerCase())
        );
        const allGOrders = telegramOrders.filter((o) => {
          const cleanGrp = String(o.customer_name || '').replace(/\s*\(#\d+\)\s*$/, '').trim().toLowerCase();
          return cleanGrp && (cleanGrp.includes(gLower) || gLower.includes(cleanGrp));
        });
        const matchGroupDate = (dStr) => {
          if (groupDetailDateFilter === 'all') return true;
          if (!dStr) return false;
          if (groupDetailDateFilter === 'custom') return dStr === groupDetailCustomDate;
          return matchDatePeriod(dStr, groupDetailDateFilter);
        };
        const gSlips = allGSlips.filter((s) => {
          const ds = s.transaction_date || (s.created_at ? toKhmerDate(s.created_at) : '');
          return matchGroupDate(ds);
        });
        const gOrders = allGOrders.filter((o) => {
          const ds = o.created_at ? toKhmerDate(o.created_at) : '';
          return matchGroupDate(ds);
        });
        return (
          <div
            onClick={() => setSelectedGroupDetail(null)}
            className="fixed inset-0 z-[9998] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-black text-slate-900">👥 ព័ត៌មានលម្អិតគ្រុប៖ {selectedGroupDetail}</h3>
                  <p className="text-xs text-slate-500">
                    Orders: {gOrders.length} • ទំនិញលក់បាន: {gOrders.reduce((s, o) => s + (Array.isArray(o.items) ? o.items.reduce((a, i) => a + (Number(i?.quantity || i?.qty) || 1), 0) : 1), 0)} មុខ • Slips: {gSlips.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedGroupDetail(null)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Date & Period Picker inside Group Detail Modal */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: '🌐 ទាំងអស់' },
                  { key: 'today', label: '📅 ថ្ងៃនេះ' },
                  { key: 'yesterday', label: '📆 ម្សិលមិញ' },
                  { key: 'month', label: '🗓️ ខែនេះ' },
                  { key: 'year', label: '📆 ឆ្នាំនេះ' },
                  { key: 'custom', label: '📌 រើសថ្ងៃ' },
                ].map((df) => (
                  <button
                    key={df.key}
                    type="button"
                    onClick={() => setGroupDetailDateFilter(df.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition ${
                      groupDetailDateFilter === df.key
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {df.label}
                  </button>
                ))}
                {groupDetailDateFilter === 'custom' && (
                  <input
                    type="date"
                    value={groupDetailCustomDate}
                    onChange={(e) => setGroupDetailCustomDate(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold"
                  />
                )}
              </div>

              {(() => {
                const toK = toKhmerDate;
                const tStr = toK(Date.now());
                const mStr = tStr.slice(0, 7);
                const yStr = tStr.slice(0, 4);
                const gQty = (o) => (Array.isArray(o.items) ? o.items.reduce((a, i) => a + (Number(i?.quantity || i?.qty) || 1), 0) : 1);
                const summarize = (mode) => {
                  const ords = allGOrders.filter((o) => {
                    const st = String(o.status || 'Pending').toLowerCase();
                    if (st === 'cancelled' || st === 'refunded') return false;
                    const ds = o.created_at ? toK(o.created_at) : '';
                    return mode === 'all' ? true : mode === 'day' ? ds === tStr : mode === 'month' ? ds.startsWith(mStr) : ds.startsWith(yStr);
                  });
                  const slps = allGSlips.filter((s) => {
                    const ds = s.transaction_date || (s.created_at ? toK(s.created_at) : '');
                    return mode === 'all' ? true : mode === 'day' ? ds === tStr : mode === 'month' ? ds.startsWith(mStr) : ds.startsWith(yStr);
                  });
                  const totalMoney = ords.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
                  const debtMoney = ords.filter((o) => String(o.status || 'Pending').toLowerCase() === 'pending').reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
                  const slipPaid = slps.filter((s) => s.status === 'verified').reduce((sum, s) => {
                    const rawA = String(s.amount || '');
                    const isK = String(s.currency || '').toUpperCase() === 'KHR' || rawA.includes('៛');
                    const n = Number(s.amount_usd) || parseFloat(rawA.replace(/[^0-9.]/g, '')) || 0;
                    return sum + (isK && !s.amount_usd ? n / 4100 : n);
                  }, 0);
                  return {
                    orders: ords.length,
                    qty: ords.reduce((sum, o) => sum + gQty(o), 0),
                    totalMoney,
                    slipPaid,
                    debtMoney,
                  };
                };
                const rows = [
                  { label: '📅 ថ្ងៃនេះ', ...summarize('day') },
                  { label: '🗓️ ខែនេះ', ...summarize('month') },
                  { label: '📆 ឆ្នាំនេះ', ...summarize('year') },
                  { label: '🌐 សរុបទាំងអស់', ...summarize('all') },
                ];
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {rows.map((r) => (
                      <div key={r.label} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
                        <div className="font-black text-slate-900">{r.label}</div>
                        <div className="text-[11px] text-slate-600">Orders: <b>{r.orders}</b> • ទំនិញ: <b>{r.qty}</b></div>
                        <div className="text-[11px] text-slate-800">សរុប: <b>${r.totalMoney.toFixed(2)}</b></div>
                        <div className="text-[11px] text-emerald-700">Slip ជោគជ័យ: <b>${r.slipPaid.toFixed(2)}</b></div>
                        <div className="text-[11px] text-rose-600">ជំពាក់: <b>${r.debtMoney.toFixed(2)}</b></div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="space-y-2">
                <div className="text-xs font-black text-slate-800">💳 បង្កាន់ដៃ Slip ({gSlips.length})</div>
                {gSlips.length === 0 ? (
                  <div className="text-xs text-slate-400 italic">គ្មាន Slip</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {gSlips.map((s) => (
                      <div key={s.id} className="border border-slate-200 rounded-xl p-2.5 flex gap-2.5 items-center">
                        {s.image_url && (
                          <img
                            src={s.image_url}
                            alt="Slip"
                            onClick={() => setLightboxSlip(s)}
                            className="w-14 h-16 object-cover rounded-lg border cursor-pointer shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-black text-slate-900">{s.amount || `$${Number(s.amount_usd || 0).toFixed(2)}`}</div>
                          <div className="font-mono text-[11px] text-slate-600 truncate">Ref: {s.reference || '-'}</div>
                          <div className="text-[10px] text-slate-400">{s.transaction_date} {s.transaction_time} • {s.status}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-black text-slate-800">📦 ការកុម្ម៉ង់ ({gOrders.length})</div>
                {gOrders.length === 0 ? (
                  <div className="text-xs text-slate-400 italic">គ្មាន Order</div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b text-slate-600 font-black">
                        <tr>
                          <th className="px-3 py-2">Order ID</th>
                          <th className="px-3 py-2">លេខទទួល & ទីតាំង</th>
                          <th className="px-3 py-2">ទំនិញ</th>
                          <th className="px-3 py-2 text-right">បោះដុំ</th>
                          <th className="px-3 py-2 text-center">ស្ថានភាព</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {gOrders.slice(0, 50).map((o) => (
                          <tr key={o.id || o.order_id}>
                            <td className="px-3 py-2 font-mono font-bold">{o.order_id}</td>
                            <td className="px-3 py-2">
                              <div className="font-bold">{o.phone || '-'}</div>
                              <div className="text-[10px] text-slate-500">{o.address || '-'}</div>
                            </td>
                            <td className="px-3 py-2">
                              {Array.isArray(o.items) ? o.items.map((i) => `${i.name || ''} x${i.quantity || i.qty || 1}`).join(', ') : '-'}
                            </td>
                            <td className="px-3 py-2 text-right font-black text-emerald-700">${Number(o.total_amount || 0).toFixed(2)}</td>
                            <td className="px-3 py-2 text-center font-bold">{o.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full-size Slip Image Lightbox */}
      {lightboxSlip && (
        <div
          onClick={() => setLightboxSlip(null)}
          className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div>
                <div className="text-sm font-black text-slate-900">
                  💳 {lightboxSlip.amount || `$${Number(lightboxSlip.amount_usd || 0).toFixed(2)}`} — {lightboxSlip.group_name}
                </div>
                <div className="text-xs text-slate-500 font-mono">
                  Ref: {lightboxSlip.reference || 'គ្មាន Ref'} • {lightboxSlip.transaction_date} {lightboxSlip.transaction_time}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxSlip(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            {lightboxSlip.image_url && (
              <img
                src={lightboxSlip.image_url}
                alt="Slip Full"
                className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-100"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
