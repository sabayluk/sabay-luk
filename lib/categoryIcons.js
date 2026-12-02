import React from 'react';

/**
 * ⭐️ បញ្ជី Icon SVG ស្តង់ដារបែងចែកតាមផ្នែក (General Store Department Categories) ⭐️
 * សម្រាប់ហាងគ្រប់មុខ (General Store / Department Store / Multi-Category Shop)
 */

export const CATEGORY_DEPARTMENTS = [
  { 
    id: 'ALL', 
    label: 'ទាំងអស់ (All Icons)', 
    icon: '🌟', 
    color: 'from-[#ff6a00] via-[#ea580c] to-[#c2410c]', 
    shadow: 'shadow-orange-500/30',
    accent: 'bg-orange-500',
    lightBg: 'bg-orange-50 text-orange-800 border-orange-200' 
  },
  { 
    id: 'fashion', 
    label: 'ម៉ូដ & សម្លៀកបំពាក់', 
    icon: '👗', 
    color: 'from-pink-500 via-rose-500 to-rose-600', 
    shadow: 'shadow-pink-500/30',
    accent: 'bg-pink-500',
    lightBg: 'bg-pink-50 text-pink-800 border-pink-200' 
  },
  { 
    id: 'footwear', 
    label: 'ស្បែកជើងគ្រប់ប្រភេទ', 
    icon: '👟', 
    color: 'from-blue-600 via-indigo-600 to-violet-600', 
    shadow: 'shadow-blue-500/30',
    accent: 'bg-blue-600',
    lightBg: 'bg-blue-50 text-blue-800 border-blue-200' 
  },
  { 
    id: 'accessories', 
    label: 'កាបូប & គ្រឿងតុបតែង', 
    icon: '👜', 
    color: 'from-amber-500 via-orange-500 to-amber-600', 
    shadow: 'shadow-amber-500/30',
    accent: 'bg-amber-500',
    lightBg: 'bg-amber-50 text-amber-900 border-amber-200' 
  },
  { 
    id: 'beauty', 
    label: 'សម្រស់ & គ្រឿងសម្អាង', 
    icon: '💄', 
    color: 'from-fuchsia-500 via-pink-500 to-rose-500', 
    shadow: 'shadow-fuchsia-500/30',
    accent: 'bg-fuchsia-500',
    lightBg: 'bg-fuchsia-50 text-fuchsia-900 border-fuchsia-200' 
  },
  { 
    id: 'electronics', 
    label: 'អេឡិចត្រូនិក, កុំព្យូទ័រ & IT', 
    icon: '💻', 
    color: 'from-cyan-600 via-blue-600 to-indigo-600', 
    shadow: 'shadow-cyan-500/30',
    accent: 'bg-cyan-600',
    lightBg: 'bg-cyan-50 text-cyan-900 border-cyan-200' 
  },
  { 
    id: 'home', 
    label: 'ផ្ទះបាយ & របស់របរ', 
    icon: '🏠', 
    color: 'from-emerald-600 via-teal-600 to-cyan-600', 
    shadow: 'shadow-emerald-500/30',
    accent: 'bg-emerald-600',
    lightBg: 'bg-emerald-50 text-emerald-900 border-emerald-200' 
  },
  { 
    id: 'food', 
    label: 'ចំណីអាហារ & ភេសជ្ជៈ', 
    icon: '🍔', 
    color: 'from-orange-500 via-amber-500 to-yellow-500', 
    shadow: 'shadow-orange-500/30',
    accent: 'bg-orange-500',
    lightBg: 'bg-orange-50 text-orange-900 border-orange-200' 
  },
  { 
    id: 'sports', 
    label: 'កីឡា & ឧបករណ៍ហាត់', 
    icon: '⚽', 
    color: 'from-lime-600 via-emerald-600 to-teal-600', 
    shadow: 'shadow-lime-500/30',
    accent: 'bg-lime-600',
    lightBg: 'bg-lime-50 text-lime-900 border-lime-200' 
  },
  { 
    id: 'medical', 
    label: 'ឱសថ & ថែទាំសុខភាព', 
    icon: '💊', 
    color: 'from-rose-500 via-red-600 to-rose-600', 
    shadow: 'shadow-rose-500/30',
    accent: 'bg-rose-500',
    lightBg: 'bg-rose-50 text-rose-900 border-rose-200' 
  },
  { 
    id: 'stationery', 
    label: 'សៀវភៅ & សម្ភារៈសិក្សា', 
    icon: '📚', 
    color: 'from-indigo-600 via-purple-600 to-violet-600', 
    shadow: 'shadow-indigo-500/30',
    accent: 'bg-indigo-600',
    lightBg: 'bg-indigo-50 text-indigo-900 border-indigo-200' 
  },
  { 
    id: 'auto_tools', 
    label: 'យានយន្ត & ឧបករណ៍', 
    icon: '🚗', 
    color: 'from-slate-700 via-slate-800 to-zinc-900', 
    shadow: 'shadow-slate-500/30',
    accent: 'bg-slate-700',
    lightBg: 'bg-slate-100 text-slate-900 border-slate-300' 
  },
  { 
    id: 'general', 
    label: 'កាដូ & ប្រូម៉ូសិនទូទៅ', 
    icon: '🎁', 
    color: 'from-violet-600 via-purple-600 to-indigo-600', 
    shadow: 'shadow-violet-500/30',
    accent: 'bg-violet-600',
    lightBg: 'bg-violet-50 text-violet-900 border-violet-200' 
  }
];

export const CATEGORY_ICONS_LIST = [
  // ================= 👗 ១. ម៉ូដ & សម្លៀកបំពាក់ (Fashion & Apparel) =================
  {
    id: 'shirt',
    department: 'fashion',
    label: 'សម្លៀកបំពាក់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.38 3.46L16 2a4 4 0 01-8 0L3.62 3.46a2 2 0 00-1.34 1.89v1.15a2 2 0 001.62 1.96l1.38.23V20a2 2 0 002 2h11a2 2 0 002-2V8.69l1.38-.23a2 2 0 001.62-1.96V5.35a2 2 0 00-1.34-1.89z" />
    )
  },
  {
    id: 'tshirt',
    department: 'fashion',
    label: 'អាវយឺត (T-Shirt)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 2a4 4 0 01-8 0L3 5l2 4 3-1v12h8V8l3 1 2-4-5-3z" />
    )
  },
  {
    id: 'dress',
    department: 'fashion',
    label: 'រ៉ូប / សំពត់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 3h6l1 4-2 3 4 11H6l4-11-2-3 1-4z" />
    )
  },
  {
    id: 'pants',
    department: 'fashion',
    label: 'ខោវែង / ជើងវែង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 3h12v4l-1 14h-4l-1-9-1 9H7L6 7V3z" />
    )
  },
  {
    id: 'coat',
    department: 'fashion',
    label: 'អាវធំ / អាវរងា',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 4l4-2h8l4 2v17a1 1 0 01-1 1H5a1 1 0 01-1-1V4zm8 0v18M8 2l4 6 4-6" />
    )
  },
  {
    id: 'baby_clothes',
    department: 'fashion',
    label: 'ខោអាវកុមារ / ទារក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4a3 3 0 00-3 3v2H6L4 12l2 2v6h12v-6l2-2-2-3h-3V7a3 3 0 00-3-3z" />
    )
  },
  {
    id: 'swimsuit',
    department: 'fashion',
    label: 'ឈុតហែលទឹក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 3a2 2 0 104 0 2 2 0 104 0v4a4 4 0 01-8 0V3zm0 11l-3 4a2 2 0 002 3h10a2 2 0 002-3l-3-4H8z" />
    )
  },
  {
    id: 'underwear',
    department: 'fashion',
    label: 'សម្លៀកបំពាក់ក្នុង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16l-2 9a6 6 0 01-6 5 6 6 0 01-6-5L4 6z" />
    )
  },

  // ================= 👟 ២. ស្បែកជើងគ្រប់ប្រភេទ (Footwear) =================
  {
    id: 'shoe',
    department: 'footwear',
    label: 'ស្បែកជើងប៉ាតា',
    path: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.2 14.3l-2.6-6.5a2 2 0 00-1.9-1.3H11l-3 3-4.5 1A2 2 0 002 12.5v3A2.5 2.5 0 004.5 18h13a2.5 2.5 0 002.5-2.5 2.5 2.5 0 00.2-1.2z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M2 14.5h18.5" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 11.5l-4-1.5" />
      </>
    )
  },
  {
    id: 'heel',
    department: 'footwear',
    label: 'ស្បែកជើងកែង',
    path: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 16l-3-7a2 2 0 00-1.8-1.2H12l-4 3-3 1.5A2 2 0 003.5 14L4 18h16.5a1 1 0 00.5-2z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 8l2 8M6 18v3" />
      </>
    )
  },
  {
    id: 'boot',
    department: 'footwear',
    label: 'ស្បែកជើងកវែង (Boots)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 3h8v9l4 2a2 2 0 011 1.7V18a2 2 0 01-2 2H7a2 2 0 01-2-2v-3l3-2V3zM8 7h8" />
    )
  },
  {
    id: 'sandal',
    department: 'footwear',
    label: 'ស្បែកជើងផ្ទាត់ / សង្រែក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 17a3 3 0 003 3h10a3 3 0 003-3v-2H4v2zm2-2l6-7 6 7M12 8v5" />
    )
  },
  {
    id: 'sports_shoe',
    department: 'footwear',
    label: 'ស្បែកជើងកីឡា / រត់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 15l2-6 5-1 4 3 6 1v4a2 2 0 01-2 2H5a2 2 0 01-2-2zm4-3l4 1m-2-4l3 2" />
    )
  },

  // ================= 👜 ៣. កាបូប & គ្រឿងតុបតែង (Bags & Accessories) =================
  {
    id: 'bag',
    department: 'accessories',
    label: 'កាបូបយួរដៃ',
    path: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 8h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V10a2 2 0 012-2z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 8V6a2 2 0 012-2h2a2 2 0 012 2v2" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 14h.01M15 14h.01" />
      </>
    )
  },
  {
    id: 'backpack',
    department: 'accessories',
    label: 'កាតាបស្ពាយ (Backpack)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 6a5 5 0 0110 0v14a2 2 0 01-2 2H9a2 2 0 01-2-2V6zm2-4h6M9 12h6M9 16h6" />
    )
  },
  {
    id: 'wallet',
    department: 'accessories',
    label: 'កាបូបលុយ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm13 5h2v2h-2v-2z" />
    )
  },
  {
    id: 'luggage',
    department: 'accessories',
    label: 'វ៉ាលីធ្វើដំណើរ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V9a2 2 0 012-2zm4-4h4v4h-4V3zM9 12v5m6-5v5" />
    )
  },
  {
    id: 'belt',
    department: 'accessories',
    label: 'ខ្សែក្រវ៉ាត់',
    path: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 10c-1-3-4-4-7-4S5 7 5 10c0 2.5 2 4 5 4s5-1.5 5-4" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 10v4c0 3 3 4 7 4s7-1 7-4v-4" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 10a2 2 0 100-4 2 2 0 000 4z" />
      </>
    )
  },
  {
    id: 'watch',
    department: 'accessories',
    label: 'នាឡិកាដៃ',
    path: (
      <>
        <rect x="7" y="5" width="10" height="14" rx="3" ry="3" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 2h6M9 22h6M17 12h1.5M12 9v3l1.5 1.5" />
      </>
    )
  },
  {
    id: 'glasses',
    department: 'accessories',
    label: 'វ៉ែនតា',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 14h3a3 3 0 003-3V9m6 5h3a3 3 0 003-3V9m-6 3a3 3 0 100-6 3 3 0 000 6zm-9 0a3 3 0 100-6 3 3 0 000 6z" />
    )
  },
  {
    id: 'hat',
    department: 'accessories',
    label: 'មួក',
    path: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4a7 7 0 00-7 7c0 2 1 3.5 2 4.5h10c1-1 2-2.5 2-4.5a7 7 0 00-7-7z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16h18a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
      </>
    )
  },
  {
    id: 'ring',
    department: 'accessories',
    label: 'ចិញ្ចៀន / ត្បូង',
    path: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8a6 6 0 100 12 6 6 0 000-12z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4l2.5 3h-5L12 4z" />
      </>
    )
  },
  {
    id: 'necklace',
    department: 'accessories',
    label: 'ខ្សែ-ក / បន្តោង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 4c0 7 3.5 12 8 12s8-5 8-12m-8 12v4m-2 0h4" />
    )
  },
  {
    id: 'tie',
    department: 'accessories',
    label: 'ក្រវ៉ាត់ក (Necktie)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 2h4l-1 3 3 9-4 8-4-8 3-9-1-3z" />
    )
  },

  // ================= 💄 ៤. សម្រស់ & គ្រឿងសម្អាង (Beauty & Personal Care) =================
  {
    id: 'perfume',
    department: 'beauty',
    label: 'ទឹកអប់ (Perfume)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 2h4M12 2v4m-5 4h10a2 2 0 012 2v8a2 2 0 01-2 2H7a2 2 0 01-2-2v-8a2 2 0 012-2z" />
    )
  },
  {
    id: 'lipstick',
    department: 'beauty',
    label: 'ក្រែម / គ្រឿង Make-up',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 10h6v11H9V10zm1-7a2 2 0 012-2v9h-4V5a2 2 0 012-2z" />
    )
  },
  {
    id: 'skincare',
    department: 'beauty',
    label: 'ឡេ / ក្រែមថែស្បែក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 8h8v12a2 2 0 01-2 2H10a2 2 0 01-2-2V8zm2-4h4v4h-4V4zm-1 0h6" />
    )
  },
  {
    id: 'soap',
    department: 'beauty',
    label: 'សាប៊ូ / បន្ទប់ទឹក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 11a5 5 0 0110 0v8a2 2 0 01-2 2H9a2 2 0 01-2-2v-8zm5-7a2 2 0 00-2 2v2h4V6a2 2 0 00-2-2z" />
    )
  },
  {
    id: 'hair_care',
    department: 'beauty',
    label: 'ថែរក្សាសក់ / សិតសក់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16v3H4V5zm2 3v11m4-11v11m4-11v11m4-11v11" />
    )
  },
  {
    id: 'spa',
    department: 'beauty',
    label: 'ម៉ាស្សា & ស្ប៉ា (Spa)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c-4 5-7 7-7 11a7 7 0 0014 0c0-4-3-6-7-11zm0 9a2 2 0 100 4 2 2 0 000-4z" />
    )
  },

  // ================= 📱 ៥. អេឡិចត្រូនិក & IT (Electronics & Gadgets) =================
  {
    id: 'phone',
    department: 'electronics',
    label: 'ទូរស័ព្ទដៃ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 4a2 2 0 012-2h6a2 2 0 012 2v16a2 2 0 01-2 2H9a2 2 0 01-2-2V4zm5 14h.01" />
    )
  },
  {
    id: 'laptop',
    department: 'electronics',
    label: 'កុំព្យូទ័រ (Laptop)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v9H4V6zm-2 12h20l-1 2H3l-1-2z" />
    )
  },
  {
    id: 'tablet',
    department: 'electronics',
    label: 'ថេប្លេត (Tablet / iPad)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 4a2 2 0 012-2h10a2 2 0 012 2v16a2 2 0 01-2 2H7a2 2 0 01-2-2V4zm7 15h.01" />
    )
  },
  {
    id: 'headphone',
    department: 'electronics',
    label: 'កាសត្រចៀក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 14a4 4 0 014-4h8a4 4 0 014 4v5a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3M5 14v-2a7 7 0 0114 0v2m-14 0h3a2 2 0 012 2v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-5z" />
    )
  },
  {
    id: 'camera',
    department: 'electronics',
    label: 'កាមេរ៉ាថតរូប',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h2.5l1.5-2h6l1.5 2H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9zm9 8a4 4 0 100-8 4 4 0 000 8z" />
    )
  },
  {
    id: 'smartwatch',
    department: 'electronics',
    label: 'នាឡិកាឆ្លាតវៃ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 3h6v3H9V3zm0 15h6v3H9v-3zm-2-9a3 3 0 013-3h4a3 3 0 013 3v6a3 3 0 01-3 3h-4a3 3 0 01-3-3V9z" />
    )
  },
  {
    id: 'tv',
    department: 'electronics',
    label: 'ទូរទស្សន៍ / អេក្រង់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V5zm5 15l4-3 4 3" />
    )
  },
  {
    id: 'speaker',
    department: 'electronics',
    label: 'ធុងបាស / Speaker',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 4a2 2 0 012-2h8a2 2 0 012 2v16a2 2 0 01-2 2H8a2 2 0 01-2-2V4zm6 3a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm0 7a3 3 0 100 6 3 3 0 000-6z" />
    )
  },
  {
    id: 'gaming',
    department: 'electronics',
    label: 'ហ្គេម (Game Console)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 11h4m-2-2v4m7-2h.01M17 9h.01M5 7h14a3 3 0 013 3v6a3 3 0 01-3 3l-3-2H8l-3 2a3 3 0 01-3-3v-6a3 3 0 013-3z" />
    )
  },
  {
    id: 'cable',
    department: 'electronics',
    label: 'ខ្សែសាក & គ្រឿងបន្ទាប់បន្សំ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 3v4m8-4v4m-9 4h10v2a5 5 0 01-5 5v3m-2 0h4" />
    )
  },
  {
    id: 'desktop_pc',
    department: 'electronics',
    label: 'កុំព្យូទ័រលើតុ / PC Build',
    path: (
      <>
        <rect x="3" y="4" width="12" height="9" rx="1.5" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 17h6m-3-4v4M17 4h3a1 1 0 011 1v14a1 1 0 01-1 1h-3a1 1 0 01-1-1V5a1 1 0 011-1zm1.5 4h1m-1 4h1m-1 4h.01" />
      </>
    )
  },
  {
    id: 'monitor',
    department: 'electronics',
    label: 'អេក្រង់ Monitor',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V5zm5 15h8m-4-3v3" />
    )
  },
  {
    id: 'cpu_chip',
    department: 'electronics',
    label: 'គ្រឿងបន្លាស់ CPU / RAM / VGA',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 7h10v10H7V7zm3 3h4v4h-4v-4z" />
    )
  },
  {
    id: 'storage_ssd',
    department: 'electronics',
    label: 'SSD / HDD / អង្គចងចាំ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm3 10h10M8 9h.01M12 9h4" />
    )
  },
  {
    id: 'keyboard',
    department: 'electronics',
    label: 'Keyboard & Mouse',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm3 3h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
    )
  },
  {
    id: 'printer',
    department: 'electronics',
    label: 'ម៉ាស៊ីនព្រីន / Scanner',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 9V4h12v5M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2m-12-3h12v5H6v-5z" />
    )
  },
  {
    id: 'router',
    department: 'electronics',
    label: 'Wi-Fi Router & បណ្តាញ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 14h14a2 2 0 012 2v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3a2 2 0 012-2zm3-5a5 5 0 018 0m-6 3a2 2 0 014 0m-6 5.5h.01M12 17.5h.01" />
    )
  },
  {
    id: 'repair_it',
    department: 'electronics',
    label: 'សេវាកម្មជួសជុល / តម្លើង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    )
  },

  // ================= 🏠 ៦. ផ្ទះបាយ & របស់របរប្រើប្រាស់ (Home & Kitchen) =================
  {
    id: 'home',
    department: 'home',
    label: 'របស់របរក្នុងផ្ទះ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l9-9 9 9M5 10v10a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V10" />
    )
  },
  {
    id: 'furniture',
    department: 'home',
    label: 'គ្រឿងសង្ហារិម / កៅអី',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 11V5a2 2 0 012-2h10a2 2 0 012 2v6m-16 0h18v6H3v-6zm3 6v4m12-4v4" />
    )
  },
  {
    id: 'kitchen',
    department: 'home',
    label: 'ឧបករណ៍ចង្ក្រានបាយ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 11h16a1 1 0 011 1v2a6 6 0 01-6 6H9a6 6 0 01-6-6v-2a1 1 0 011-1zm4-6v3m4-3v3m4-3v3" />
    )
  },
  {
    id: 'cup',
    department: 'home',
    label: 'កែវ / ពែងកាហ្វេ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 6h12v9a4 4 0 01-4 4H9a4 4 0 01-4-4V6zm12 2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2V8zM3 21h16" />
    )
  },
  {
    id: 'bed',
    department: 'home',
    label: 'កម្រាលពូក / ខ្នើយ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v13m18-13v13M3 13h18M5 13V9a2 2 0 012-2h10a2 2 0 012 2v4" />
    )
  },
  {
    id: 'lamp',
    department: 'home',
    label: 'អំពូលភ្លើង / តុបតែង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 3h6l3 7H6l3-7zm3 7v10m-3 0h6" />
    )
  },
  {
    id: 'cleaning',
    department: 'home',
    label: 'សម្ភារៈសម្អាតផ្ទះ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M14 3l7 7-3 3-7-7 3-3zm-4 6l-6 6a2 2 0 000 2.8l2.4 2.4a2 2 0 002.8 0l6-6-5.2-5.2z" />
    )
  },

  // ================= 🍔 ៧. ចំណីអាហារ & ភេសជ្ជៈ (Food & Beverages) =================
  {
    id: 'food',
    department: 'food',
    label: 'ម្ហូបអាហារ / អាហារសម្រន់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4a7 7 0 00-7 7v1h14v-1a7 7 0 00-7-7zM4 16h16a2 2 0 01-2 2H6a2 2 0 01-2-2z" />
    )
  },
  {
    id: 'drink',
    department: 'food',
    label: 'ភេសជ្ជៈ / ទឹកផ្លែឈើ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 3h12l-2 17a2 2 0 01-2 2H10a2 2 0 01-2-2L6 3zm0 4h12M15 3l2-2" />
    )
  },
  {
    id: 'coffee',
    department: 'food',
    label: 'កាហ្វេ / តែ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 8h12v7a4 4 0 01-4 4H8a4 4 0 01-4-4V8zm12 2h2a2 2 0 012 2v1a2 2 0 01-2 2h-2v-5zM7 3v2m4-2v2m4-2v2" />
    )
  },
  {
    id: 'cake',
    department: 'food',
    label: 'នំខេក / នំបុ័ង (Bakery)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 14h16v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zm2-5h12v5H6V9zm6-6a1 1 0 011 1v2h-2V4a1 1 0 011-1z" />
    )
  },
  {
    id: 'fruit',
    department: 'food',
    label: 'ផ្លែឈើស្រស់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6a6 6 0 106 6c0-3.3-2.7-6-6-6zm0-4c0 2-1 3-3 3" />
    )
  },
  {
    id: 'vegetable',
    department: 'food',
    label: 'បន្លែបង្ការ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21l-7-7a5 5 0 017-7l7 7a5 5 0 01-7 7zM12 7l4 4" />
    )
  },
  {
    id: 'groceries',
    department: 'food',
    label: 'ទំនិញចាប់ហួយ / Minimart',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l2 12h11l2-8H6M9 20a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm8 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" />
    )
  },

  // ================= ⚽ ៨. កីឡា & ឧបករណ៍ហាត់ប្រាណ (Sports & Fitness) =================
  {
    id: 'football',
    department: 'sports',
    label: 'បាល់ទាត់ / បាល់បោះ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3a9 9 0 100 18 9 9 0 000-18zm0 4l3 3-1 4h-4l-1-4 3-3z" />
    )
  },
  {
    id: 'gym',
    department: 'sports',
    label: 'លើកទម្ងន់ / Gym',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10v4m3-6v8m0-4h12m0 0v-4m0 8v-8m3 2v4" />
    )
  },
  {
    id: 'bicycle',
    department: 'sports',
    label: 'កង់ / ជិះកង់',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 18a3 3 0 100-6 3 3 0 000 6zm14 0a3 3 0 100-6 3 3 0 000 6zm-14-3h4l3-5h4l2 5m-5-5l-2 5M12 8V6h3" />
    )
  },
  {
    id: 'camping',
    department: 'sports',
    label: 'បោះតង់ / ដើរព្រៃ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 20l9-16 9 16H3zm9-16v16" />
    )
  },
  {
    id: 'yoga',
    department: 'sports',
    label: 'យូហ្គា & សុខភាព',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4a2 2 0 100 4 2 2 0 000-4zm-5 7h10l-2 9H9l-2-9zM4 11l4 2m12-2l-4 2" />
    )
  },

  // ================= 💊 ៩. ឱសថ & ថែទាំសុខភាព (Pharmacy & Medical) =================
  {
    id: 'pill',
    department: 'medical',
    label: 'ថ្នាំពេទ្យ / វីតាមីន',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 4.5l9 9a4.24 4.24 0 01-6 6l-9-9a4.24 4.24 0 016-6zm-3 9l6-6" />
    )
  },
  {
    id: 'firstaid',
    department: 'medical',
    label: 'ប្រអប់សង្គ្រោះបឋម',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16a2 2 0 012 2v11a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2zm5-3h6v3H9V3zm3 7v6m-3-3h6" />
    )
  },
  {
    id: 'medical',
    department: 'medical',
    label: 'ឧបករណ៍វេជ្ជសាស្ត្រ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18m-9-9h18M6 6l12 12M6 18L18 6" />
    )
  },

  // ================= 📚 ១០. សៀវភៅ & សម្ភារៈសិក្សា (Books & Stationery) =================
  {
    id: 'book',
    department: 'stationery',
    label: 'សៀវភៅ / ប្រលោមលោក',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    )
  },
  {
    id: 'stationery',
    department: 'stationery',
    label: 'ប៊ិច & សម្ភារៈការិយាល័យ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
    )
  },
  {
    id: 'toy',
    department: 'stationery',
    label: 'ប្រដាប់ក្មេងលេង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    )
  },
  {
    id: 'music',
    department: 'stationery',
    label: 'ឧបករណ៍តន្ត្រី / សិល្បៈ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V6l12-2v13M9 19a3 3 0 11-6 0 3 3 0 016 0zm12-2a3 3 0 11-6 0 3 3 0 016 0z" />
    )
  },

  // ================= 🚗 ១១. យានយន្ត & ឧបករណ៍ជួសជុល (Automotive & Hardware) =================
  {
    id: 'car',
    department: 'auto_tools',
    label: 'គ្រឿងបន្លាស់រថយន្ត',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 11l2-5h10l2 5M4 11h16a1 1 0 011 1v5a1 1 0 01-1 1h-1a2 2 0 01-4 0H9a2 2 0 01-4 0H4a1 1 0 01-1-1v-5a1 1 0 011-1zm3 8a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm10 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" />
    )
  },
  {
    id: 'motorcycle',
    department: 'auto_tools',
    label: 'ម៉ូតូ / មួកការពារ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 17a3 3 0 100-6 3 3 0 000 6zm14 0a3 3 0 100-6 3 3 0 000 6zm-14-3l4-4h4l3 4m-3-4l-2-3h-3" />
    )
  },
  {
    id: 'tool',
    department: 'auto_tools',
    label: 'ឧបករណ៍ជួសជុល / ជាង',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
    )
  },

  // ================= 🎁 ១២. កាដូ & ប្រូម៉ូសិនទូទៅ (Gifts, Promos & General) =================
  {
    id: 'gift',
    department: 'general',
    label: 'កាដូ / អំណោយ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v13m0-13V4a2 2 0 112 2h-2zm0 0V4a2 2 0 10-2 2h2zm-8 4h16v9a2 2 0 01-2 2H6a2 2 0 01-2-2v-9zm-1-4h18a1 1 0 011 1v3H2V9a1 1 0 011-1z" />
    )
  },
  {
    id: 'tag',
    department: 'general',
    label: 'បញ្ចុះតម្លៃ / Sale',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M4.93 4.93a10 10 0 0114.14 0l1.41 1.41a2 2 0 010 2.83L11 18.66a2 2 0 01-2.83 0L3.52 14.01a2 2 0 010-2.83l1.41-1.41a10 10 0 010-4.84z" />
    )
  },
  {
    id: 'star',
    department: 'general',
    label: 'ពេញនិយម (Best Seller)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
    )
  },
  {
    id: 'fire',
    department: 'general',
    label: 'ទំនិញក្តៅៗ (Hot Trending)',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
    )
  },
  {
    id: 'box',
    department: 'general',
    label: 'ប្រអប់ទំនិញទូទៅ',
    path: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    )
  }
];

/**
 * ⭐️ Render SVG Icon តាមរយៈ Icon ID ⭐️
 */
export const renderCategorySvg = (iconId, className = 'w-5 h-5') => {
  const targetId = (iconId || 'box').toLowerCase().trim();
  const found = CATEGORY_ICONS_LIST.find(i => i.id === targetId);

  return (
    <svg 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="1.8" 
      viewBox="0 0 24 24" 
      className={className}
    >
      {found ? found.path : (
        <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      )}
    </svg>
  );
};

/**
 * ⭐️ គំរូប្រភេទផលិតផលស្តង់ដារតាមប្រភេទអាជីវកម្ម (Industry Category Templates) ⭐️
 * ការពារកុំឱ្យហាងបង្កើតថ្មី (ដូចជា ហាងកុំព្យូទ័រ/PC, ទូរស័ព្ទ, កាហ្វេ, គ្រឿងសម្អាង...) លោតទៅទាញប្រភេទស្បែកជើង!
 */
export const BUSINESS_CATEGORY_TEMPLATES = {
  computer_pc: {
    key: 'computer_pc',
    label: '💻 ហាងកុំព្យូទ័រ, PC Build & គ្រឿង IT',
    shortLabel: 'PC & IT',
    badgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
    defaultDept: 'electronics',
    defaultIcon: 'laptop',
    placeholderExample: 'ឧ. កុំព្យូទ័រយួរដៃ (Laptop), PC Build, អេក្រង់ Monitor, RAM / SSD...',
    categories: [
      { name: 'កុំព្យូទ័រយួរដៃ (Laptops)', icon: 'laptop' },
      { name: 'កុំព្យូទ័រលើតុ & PC Build', icon: 'desktop_pc' },
      { name: 'អេក្រង់ Monitor', icon: 'monitor' },
      { name: 'គ្រឿងបន្លាស់ PC (CPU / RAM / VGA)', icon: 'cpu_chip' },
      { name: 'អង្គចងចាំ (SSD / HDD / Flash)', icon: 'storage_ssd' },
      { name: 'ហ្គេម & Gaming Gear', icon: 'gaming' },
      { name: 'Keyboard, Mouse & កាស', icon: 'keyboard' },
      { name: 'ម៉ាស៊ីនព្រីន & ឧបករណ៍ការិយាល័យ', icon: 'printer' },
      { name: 'Wi-Fi Router & បណ្តាញ', icon: 'router' },
      { name: 'សេវាកម្មជួសជុល & តម្លើង', icon: 'repair_it' },
    ]
  },
  electronics: {
    key: 'electronics',
    label: '📱 ហាងទូរស័ព្ទ & គ្រឿងអេឡិចត្រូនិក',
    shortLabel: 'Phone & Tech',
    badgeColor: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    defaultDept: 'electronics',
    defaultIcon: 'phone',
    placeholderExample: 'ឧ. ទូរស័ព្ទ iPhone, ថេប្លេត iPad, កាស AirPods, ខ្សែសាក...',
    categories: [
      { name: 'ទូរស័ព្ទដៃ (Smartphones)', icon: 'phone' },
      { name: 'ថេប្លេត & iPad', icon: 'tablet' },
      { name: 'កុំព្យូទ័រ (Laptops)', icon: 'laptop' },
      { name: 'នាឡិកាឆ្លាតវៃ (Smartwatch)', icon: 'smartwatch' },
      { name: 'កាស & ធុងបាស (Audio)', icon: 'headphone' },
      { name: 'ខ្សែសាក & គ្រឿងបន្ទាប់បន្សំ', icon: 'cable' },
      { name: 'កាមេរ៉ា & ឧបករណ៍ថត', icon: 'camera' },
    ]
  },
  shoes_fashion: {
    key: 'shoes_fashion',
    label: '👟 ស្បែកជើង និងម៉ូដសម្លៀកបំពាក់',
    shortLabel: 'Shoes & Fashion',
    badgeColor: 'bg-orange-50 text-orange-700 border-orange-200',
    defaultDept: 'footwear',
    defaultIcon: 'shoe',
    placeholderExample: 'ឧ. ស្បែកជើងបុរស, ស្បែកជើងកែងនារី, កាបូបយួរ...',
    categories: [
      { name: 'ស្បែកជើងបុរស', icon: 'shoe' },
      { name: 'ស្បែកជើងនារី', icon: 'heel' },
      { name: 'កាបូប & ខ្សែក្រវាត់', icon: 'bag' },
      { name: 'សម្លៀកបំពាក់', icon: 'shirt' },
      { name: 'ទូទៅ', icon: 'box' },
    ]
  },
  clothing: {
    key: 'clothing',
    label: '👗 សម្លៀកបំពាក់ & កាបូប',
    shortLabel: 'Fashion',
    badgeColor: 'bg-pink-50 text-pink-700 border-pink-200',
    defaultDept: 'fashion',
    defaultIcon: 'shirt',
    placeholderExample: 'ឧ. អាវយឺត, រ៉ូប, ខោខូវប៊យ, កាបូបយួរដៃ...',
    categories: [
      { name: 'អាវយឺត & អាវសាច់ក្រណាត់', icon: 'shirt' },
      { name: 'រ៉ូប & សម្លៀកបំពាក់នារី', icon: 'dress' },
      { name: 'ខោជើងវែង & ខោខូវប៊យ', icon: 'pants' },
      { name: 'កាបូប & កាតាប', icon: 'bag' },
      { name: 'នាឡិកា & គ្រឿងតុបតែង', icon: 'watch' },
    ]
  },
  cosmetics: {
    key: 'cosmetics',
    label: '💄 គ្រឿងសម្អាង & ថែរក្សាសម្រស់',
    shortLabel: 'Beauty',
    badgeColor: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
    defaultDept: 'beauty',
    defaultIcon: 'skincare',
    placeholderExample: 'ឧ. ឡេថែស្បែក, ក្រែមលាបមាត់, ទឹកអប់, សាប៊ូលាងមុខ...',
    categories: [
      { name: 'ថែរក្សាស្បែកមុខ (Skincare)', icon: 'skincare' },
      { name: 'គ្រឿង Make-up & ក្រែម', icon: 'lipstick' },
      { name: 'ទឹកអប់ (Perfume)', icon: 'perfume' },
      { name: 'ថែរក្សាសក់ & ដងខ្លួន', icon: 'hair_care' },
      { name: 'សាប៊ូ & សម្អាតខ្លួន', icon: 'soap' },
    ]
  },
  coffee_drink: {
    key: 'coffee_drink',
    label: '☕ ហាងកាហ្វេ, ភេសជ្ជៈ & នំ',
    shortLabel: 'Cafe & Drink',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
    defaultDept: 'food',
    defaultIcon: 'coffee',
    placeholderExample: 'ឧ. កាហ្វេទឹកដោះគោ, តែបៃតង, ទឹកផ្លែឈើក្រឡុក, នំខេក...',
    categories: [
      { name: 'កាហ្វេ (Hot & Iced Coffee)', icon: 'coffee' },
      { name: 'តែ & ភេសជ្ជៈពិសេស', icon: 'drink' },
      { name: 'នំខេក & នំបុ័ង (Bakery)', icon: 'cake' },
      { name: 'អាហារសម្រន់ (Snacks)', icon: 'food' },
      { name: 'ទំនិញ & គ្រឿងផ្សំ', icon: 'cup' },
    ]
  },
  grocery: {
    key: 'grocery',
    label: '🏪 តូបលក់រាយ, គ្រឿងទេស & Minimart',
    shortLabel: 'Mart & Grocery',
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    defaultDept: 'food',
    defaultIcon: 'groceries',
    placeholderExample: 'ឧ. ភេសជ្ជៈ, អាហារកំប៉ុង, សម្ភារៈប្រើប្រាស់, សម្អាតផ្ទះ...',
    categories: [
      { name: 'ទំនិញប្រើប្រាស់ប្រចាំថ្ងៃ', icon: 'groceries' },
      { name: 'ម្ហូបអាហារ & អាហារសម្រន់', icon: 'food' },
      { name: 'ភេសជ្ជៈគ្រប់ប្រភេទ', icon: 'drink' },
      { name: 'សម្ភារៈសម្អាត & បន្ទប់ទឹក', icon: 'cleaning' },
      { name: 'សម្ភារៈផ្ទះបាយ & ទូទៅ', icon: 'kitchen' },
    ]
  },
  other: {
    key: 'other',
    label: '📦 អាជីវកម្មទូទៅ (General Store)',
    shortLabel: 'General Store',
    badgeColor: 'bg-slate-100 text-slate-700 border-slate-200',
    defaultDept: 'general',
    defaultIcon: 'box',
    placeholderExample: 'ឧ. ទំនិញពេញនិយម, ម៉ូតថ្មី, ប្រូម៉ូសិន, កាដូ...',
    categories: [
      { name: 'ទំនិញពេញនិយម', icon: 'star' },
      { name: 'ទំនិញមកដល់ថ្មី', icon: 'fire' },
      { name: 'ប្រូម៉ូសិន & បញ្ចុះតម្លៃ', icon: 'tag' },
      { name: 'កាដូ & អំណោយ', icon: 'gift' },
      { name: 'ទំនិញទូទៅ', icon: 'box' },
    ]
  }
};

/**
 * ⭐️ វិភាគប្រភេទហាងឆ្លាតវៃពី business_type + ឈ្មោះហាង / Slug ⭐️
 */
export const detectStoreBusinessTemplateKey = (store) => {
  if (!store || store.id === 'store_default_sabayluk') return 'shoes_fashion';

  const bType = (store.business_type || '').toLowerCase().trim();
  const textSignal = `${store.name || ''} ${store.slug || ''} ${store.settings?.storeName || ''}`.toLowerCase();

  // Priority 1: Computer / PC / IT keywords in business_type OR store name/slug
  if (
    bType === 'computer_pc' ||
    bType === 'pc' ||
    bType === 'it' ||
    /\b(pc|it|cpu|gpu|laptop|notebook|desktop|computer|bostech|gaming|hardware|tech|cyber|msi|asus|dell|lenovo)\b/i.test(textSignal) ||
    textSignal.includes('កុំព្យូទ័រ')
  ) {
    return 'computer_pc';
  }

  // Priority 2: Direct known business_type mapping
  if (BUSINESS_CATEGORY_TEMPLATES[bType]) {
    return bType;
  }

  // Priority 3: Keyword detection fallback on store name/slug
  if (/\b(phone|mobile|iphone|samsung|gadget|electronic|electro)\b/i.test(textSignal) || textSignal.includes('ទូរស័ព្ទ') || textSignal.includes('អេឡិចត្រូនិក')) {
    return 'electronics';
  }
  if (/\b(coffee|cafe|tea|boba|drink|bakery|cake)\b/i.test(textSignal) || textSignal.includes('កាហ្វេ') || textSignal.includes('ភេសជ្ជៈ')) {
    return 'coffee_drink';
  }
  if (/\b(cosmetic|beauty|skin|makeup|salon|spa)\b/i.test(textSignal) || textSignal.includes('គ្រឿងសម្អាង') || textSignal.includes('សម្រស់')) {
    return 'cosmetics';
  }
  if (/\b(mart|mini|grocery|market|food)\b/i.test(textSignal) || textSignal.includes('ម៉ាត') || textSignal.includes('គ្រឿងទេស')) {
    return 'grocery';
  }
  if (/\b(cloth|boutique|apparel|dress|wear|fashion)\b/i.test(textSignal) || textSignal.includes('សម្លៀកបំពាក់')) {
    return 'clothing';
  }
  if (/\b(shoe|sneaker|footwear)\b/i.test(textSignal) || textSignal.includes('ស្បែកជើង')) {
    return 'shoes_fashion';
  }

  return 'other';
};

export const getDefaultCategoriesForStore = (store) => {
  const storeId = store?.id || 'store_default_sabayluk';
  const tplKey = detectStoreBusinessTemplateKey(store);
  const template = BUSINESS_CATEGORY_TEMPLATES[tplKey] || BUSINESS_CATEGORY_TEMPLATES.other;
  return template.categories.map((cat, idx) => ({
    id: `tpl_${tplKey}_${idx + 1}`,
    name: cat.name,
    icon: cat.icon,
    store_id: storeId,
  }));
};

export const getDefaultDeptAndIconForStore = (store) => {
  const tplKey = detectStoreBusinessTemplateKey(store);
  const template = BUSINESS_CATEGORY_TEMPLATES[tplKey] || BUSINESS_CATEGORY_TEMPLATES.other;
  return {
    templateKey: tplKey,
    defaultDept: template.defaultDept || 'ALL',
    defaultIcon: template.defaultIcon || 'box',
    placeholderExample: template.placeholderExample || 'ឧ. ឈ្មោះប្រភេទទំនិញថ្មី...',
    template,
  };
};

// រកមើលថាតើទិន្នន័យ Categories បច្ចុប្បន្នជាទិន្នន័យ Fallback ស្បែកជើងចាស់របស់ Sabay Luk ឬទេ
export const isLegacyShoePlaceholderList = (cats) => {
  if (!Array.isArray(cats) || cats.length === 0) return false;
  const legacyNames = new Set(['ស្បែកជើងបុរស', 'ស្បែកជើងនារី', 'កាបូប & ខ្សែក្រវាត់', 'សម្លៀកបំពាក់', 'ទូទៅ', 'ស្បែកជើង', 'នាឡិកា', 'កាបូប', 'ខ្សែក្រវ៉ាត់']);
  return cats.every(c => legacyNames.has((c.name || '').trim()));
};
