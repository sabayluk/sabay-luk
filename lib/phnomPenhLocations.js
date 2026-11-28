// lib/phnomPenhLocations.js
// ⭐️ តារាងទិន្នន័យផ្លូវការនៃរាជធានីភ្នំពេញ (១៤ ខណ្ឌ និង សង្កាត់លម្អិតទាំងអស់) ព្រមទាំងតម្លៃដឹកជញ្ជូនស្តង់ដារទីផ្សារជាក់ស្តែង ⭐️

export const PHNOM_PENH_KHANS = [
  {
    id: 'daun_penh',
    nameKm: 'ខណ្ឌដូនពេញ',
    nameEn: 'Daun Penh',
    zone: 'inner',
    zoneLabelKm: 'កណ្តាលក្រុង (Core)',
    zoneBadgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    defaultFee: 1.25,
    popularSangkats: 'ផ្សារថ្មី, ផ្សារចាស់, បឹងរាំង, ជ័យជំនះ, វត្តភ្នំ, ស្រះចក',
    sangkats: [
      'ផ្សារថ្មីទី១', 'ផ្សារថ្មីទី២', 'ផ្សារថ្មីទី៣', 'បឹងរាំង', 
      'ផ្សារកណ្តាលទី១', 'ផ្សារកណ្តាលទី២', 'ផ្សារចាស់', 'ជ័យជំនះ', 
      'វត្តភ្នំ', 'ស្រះចក', 'ចតុមុខ'
    ]
  },
  {
    id: 'chamkarmon',
    nameKm: 'ខណ្ឌចំការមន',
    nameEn: 'Chamkarmon',
    zone: 'inner',
    zoneLabelKm: 'កណ្តាលក្រុង (Core)',
    zoneBadgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    defaultFee: 1.25,
    popularSangkats: 'ទន្លេបាសាក់, ទួលទំពូង, បឹងត្របែក, ផ្សារដើមថ្កូវ',
    sangkats: [
      'ទន្លេបាសាក់', 'ទួលទំពូងទី១', 'ទួលទំពូងទី២', 'បឹងត្របែក', 'ផ្សារដើមថ្កូវ'
    ]
  },
  {
    id: '7_makara',
    nameKm: 'ខណ្ឌ៧មករា',
    nameEn: 'Prampir Makara (7 Makara)',
    zone: 'inner',
    zoneLabelKm: 'កណ្តាលក្រុង (Core)',
    zoneBadgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    defaultFee: 1.25,
    popularSangkats: 'អូរឫស្សី, វាលវង់, មនោរម្យ, មិត្តភាព, បឹងព្រលិត',
    sangkats: [
      'អូរឫស្សីទី១', 'អូរឫស្សីទី២', 'អូរឫស្សីទី៣', 'អូរឫស្សីទី៤', 
      'មនោរម្យ', 'មិត្តភាព', 'វាលវង់', 'បឹងព្រលិត'
    ]
  },
  {
    id: 'toul_kork',
    nameKm: 'ខណ្ឌទួលគោក',
    nameEn: 'Toul Kork',
    zone: 'inner',
    zoneLabelKm: 'កណ្តាលក្រុង (Core)',
    zoneBadgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    defaultFee: 1.25,
    popularSangkats: 'បឹងកក់, ផ្សារដេប៉ូ, ទឹកល្អក់, ផ្សារដើមគ',
    sangkats: [
      'បឹងកក់ទី១', 'បឹងកក់ទី២', 'ផ្សារដេប៉ូទី១', 'ផ្សារដេប៉ូទី២', 'ផ្សារដេប៉ូទី៣', 
      'ទឹកល្អក់ទី១', 'ទឹកល្អក់ទី២', 'ទឹកល្អក់ទី៣', 'ផ្សារដើមគ', 'បឹងសាឡាង'
    ]
  },
  {
    id: 'boeung_keng_kang',
    nameKm: 'ខណ្ឌបឹងកេងកង',
    nameEn: 'Boeung Keng Kang (BKK)',
    zone: 'inner',
    zoneLabelKm: 'កណ្តាលក្រុង (Core)',
    zoneBadgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    defaultFee: 1.25,
    popularSangkats: 'BKK1, BKK2, BKK3, អូឡាំពិក, ទំនប់ទឹក',
    sangkats: [
      'បឹងកេងកងទី១', 'បឹងកេងកងទី២', 'បឹងកេងកងទី៣', 
      'អូឡាំពិក', 'ទំនប់ទឹក', 'ទួលស្វាយព្រៃទី១', 'ទួលស្វាយព្រៃទី២'
    ]
  },
  {
    id: 'mean_chey',
    nameKm: 'ខណ្ឌមានជ័យ',
    nameEn: 'Mean Chey',
    zone: 'mid',
    zoneLabelKm: 'ក្បែរក្រុង (Mid Zone)',
    zoneBadgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
    defaultFee: 1.50,
    popularSangkats: 'ស្ទឹងមានជ័យ, បឹងទំពុន, ចាក់អង្រែលើ, ចាក់អង្រែក្រោម',
    sangkats: [
      'ស្ទឹងមានជ័យទី១', 'ស្ទឹងមានជ័យទី២', 'ស្ទឹងមានជ័យទី៣', 
      'បឹងទំពុនទី១', 'បឹងទំពុនទី២', 'ចាក់អង្រែលើ', 'ចាក់អង្រែក្រោម'
    ]
  },
  {
    id: 'sen_sok',
    nameKm: 'ខណ្ឌសែនសុខ',
    nameEn: 'Sen Sok',
    zone: 'mid',
    zoneLabelKm: 'ក្បែរក្រុង (Mid Zone)',
    zoneBadgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
    defaultFee: 1.50,
    popularSangkats: 'ភ្នំពេញថ្មី, ទឹកថ្លា, គោកឃ្លាង, អូរបែកក្អម, ឃ្មួញ',
    sangkats: [
      'ភ្នំពេញថ្មី', 'ទឹកថ្លា', 'គោកឃ្លាង', 'ឃ្មួញ', 'ក្រាំងធ្នង់', 'អូរបែកក្អម'
    ]
  },
  {
    id: 'russey_keo',
    nameKm: 'ខណ្ឌឫស្សីកែវ',
    nameEn: 'Russey Keo',
    zone: 'mid',
    zoneLabelKm: 'ក្បែរក្រុង (Mid Zone)',
    zoneBadgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
    defaultFee: 1.50,
    popularSangkats: 'ទួលសង្កែ, ឫស្សីកែវ, គីឡូម៉ែត្រ៦, ស្វាយប៉ាក',
    sangkats: [
      'ទួលសង្កែទី១', 'ទួលសង្កែទី២', 'ឫស្សីកែវ', 'គីឡូម៉ែត្រលេខ៦', 
      'ស្វាយប៉ាក', 'ច្រាំងចំរេះទី១', 'ច្រាំងចំរេះទី២'
    ]
  },
  {
    id: 'chbar_ampov',
    nameKm: 'ខណ្ឌច្បារអំពៅ',
    nameEn: 'Chbar Ampov',
    zone: 'bridge',
    zoneLabelKm: 'ឆ្លងស្ពាន / ត្រើយម្ខាង',
    zoneBadgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    defaultFee: 1.75,
    popularSangkats: 'ច្បារអំពៅ, ព្រែកឯង, និរោធ, វាលស្បូវ, ក្បាលកោះ',
    sangkats: [
      'ច្បារអំពៅទី១', 'ច្បារអំពៅទី២', 'និរោធ', 'ព្រែកប្រា', 
      'ព្រែកឯង', 'ព្រែកថ្មី', 'ក្បាលកោះ', 'វាលស្បូវ'
    ]
  },
  {
    id: 'chroy_changvar',
    nameKm: 'ខណ្ឌជ្រោយចង្វារ',
    nameEn: 'Chroy Changvar',
    zone: 'bridge',
    zoneLabelKm: 'ឆ្លងស្ពាន / ជ្រោយចង្វារ',
    zoneBadgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    defaultFee: 1.75,
    popularSangkats: 'ជ្រោយចង្វារ, ព្រែកលៀប, ព្រែកតាសេក, បាក់ខែង',
    sangkats: [
      'ជ្រោយចង្វារ', 'ព្រែកលៀប', 'ព្រែកតាសេក', 'កោះដាច់', 'បាក់ខែង'
    ]
  },
  {
    id: 'por_senchey',
    nameKm: 'ខណ្ឌពោធិ៍សែនជ័យ',
    nameEn: 'Por Senchey',
    zone: 'outer',
    zoneLabelKm: 'ជាយក្រុង (Outer Ring)',
    zoneBadgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
    defaultFee: 2.00,
    popularSangkats: 'ចោមចៅ, កាកាប, ត្រពាំងក្រសាំង, សំរោងក្រោម',
    sangkats: [
      'ចោមចៅទី១', 'ចោមចៅទី២', 'ចោមចៅទី៣', 'កាកាបទី១', 'កាកាបទី២', 
      'ត្រពាំងក្រសាំង', 'សំរោងក្រោម'
    ]
  },
  {
    id: 'dangkao',
    nameKm: 'ខណ្ឌដង្កោ',
    nameEn: 'Dangkao',
    zone: 'outer',
    zoneLabelKm: 'ជាយក្រុង (Outer Ring)',
    zoneBadgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
    defaultFee: 2.00,
    popularSangkats: 'ដង្កោ, ព្រៃស, ព្រៃវែង, ជើងឯក, គងនយ',
    sangkats: [
      'ដង្កោ', 'ព្រៃស', 'ព្រៃវែង', 'ពងទឹក', 'ជើងឯក', 
      'ស្ពានថ្ម', 'ព្រែកកំពឹស', 'រលួស', 'គងនយ', 'ទៀន', 'សាក់សំពៅ', 'ក្រាំងពង្រ'
    ]
  },
  {
    id: 'kamboul',
    nameKm: 'ខណ្ឌកំបូល',
    nameEn: 'Kamboul',
    zone: 'far',
    zoneLabelKm: 'ជាយក្រុងឆ្ងាយ (Far Suburbs)',
    zoneBadgeColor: 'bg-purple-50 text-purple-700 border-purple-200',
    defaultFee: 2.50,
    popularSangkats: 'កំបូល, កន្ទោក, បឹងធំ, ភ្លើងឆេះរទេះ, ស្នោ',
    sangkats: [
      'កំបូល', 'កន្ទោក', 'ឪឡោក', 'ស្នោ', 'ភ្លើងឆេះរទេះ', 'បឹងធំ', 'ប្រទះឡាង'
    ]
  },
  {
    id: 'prek_pnov',
    nameKm: 'ខណ្ឌព្រែកភ្នៅ',
    nameEn: 'Prek Pnov',
    zone: 'far',
    zoneLabelKm: 'ជាយក្រុងឆ្ងាយ (Far Suburbs)',
    zoneBadgeColor: 'bg-purple-50 text-purple-700 border-purple-200',
    defaultFee: 2.50,
    popularSangkats: 'ព្រែកភ្នៅ, ពញាពន់, សំរោង, គោករកា, ពន្សាំង',
    sangkats: [
      'ព្រែកភ្នៅ', 'ពញាពន់', 'សំរោង', 'គោករកា', 'ពន្សាំង'
    ]
  }
];

// ⭐️ បង្កើត Default Rates Map ⭐️
export const DEFAULT_PHNOM_PENH_RATES = PHNOM_PENH_KHANS.reduce((acc, khan) => {
  acc[khan.id] = khan.defaultFee;
  return acc;
}, {});

// ⭐️ គម្រូ Preset តម្លៃដឹកជញ្ជូនរហ័ស ⭐️
export const PRESET_DELIVERY_MODES = {
  REALISTIC_MARKET: {
    id: 'market',
    name: '⚡ ស្តង់ដារទីផ្សារជាក់ស្តែង ($1.25 - $2.50)',
    description: 'កណ្តាលក្រុង $1.25 • ក្បែរក្រុង $1.50 • ឆ្លងស្ពាន $1.75 • ជាយក្រុង $2.00 • ឆ្ងាយ $2.50',
    rates: { ...DEFAULT_PHNOM_PENH_RATES }
  },
  FLAT_150: {
    id: 'flat150',
    name: '✨ តម្លៃស្មើគ្នា $1.50 គ្រប់ខណ្ឌ',
    description: 'គ្រប់ខណ្ឌទាំង ១៤ គិតតម្លៃថេរ $1.50 ស្មើគ្នា',
    rates: PHNOM_PENH_KHANS.reduce((acc, k) => ({ ...acc, [k.id]: 1.50 }), {})
  },
  FLAT_200: {
    id: 'flat200',
    name: '✨ តម្លៃស្មើគ្នា $2.00 គ្រប់ខណ្ឌ',
    description: 'គ្រប់ខណ្ឌទាំង ១៤ គិតតម្លៃថេរ $2.00 ស្មើគ្នា',
    rates: PHNOM_PENH_KHANS.reduce((acc, k) => ({ ...acc, [k.id]: 2.00 }), {})
  },
  TIERED_SIMPLE: {
    id: 'tiered_simple',
    name: '🎯 គិតជា ២ កម្រិត ($1.50 ក្នុងក្រុង / $2.00 ក្រៅក្រុង)',
    description: 'ខណ្ឌក្នុងក្រុង $1.50 និងខណ្ឌជាយក្រុង (ពោធិ៍សែនជ័យ, ដង្កោ, កំបូល, ព្រែកភ្នៅ) $2.00',
    rates: PHNOM_PENH_KHANS.reduce((acc, k) => {
      acc[k.id] = ['outer', 'far'].includes(k.zone) ? 2.00 : 1.50;
      return acc;
    }, {})
  }
};

/**
 * ស្វែងរកតម្លៃដឹកជញ្ជូនសម្រាប់ខណ្ឌជាក់លាក់
 * @param {string} khanIdOrName - ID ឬ ឈ្មោះខណ្ឌ
 * @param {object} customRates - តារាងតម្លៃដែលម្ចាស់ហាងបានកំណត់
 * @param {number|string} fallbackRate - តម្លៃបំរុង (default Phnom Penh rate e.g. 1.50)
 * @returns {number} តម្លៃដឹកជញ្ជូនជា USD
 */
export function getKhanDeliveryFee(khanIdOrName, customRates = {}, fallbackRate = 1.50) {
  if (!khanIdOrName) return parseFloat(fallbackRate) || 1.50;

  const clean = khanIdOrName.toString().trim().toLowerCase();
  
  // ១. ស្វែងរកតាម ID
  const matchedById = PHNOM_PENH_KHANS.find(k => k.id === clean || k.id === clean.replace(/\s+/g, '_'));
  if (matchedById) {
    const custom = customRates?.[matchedById.id];
    if (custom !== undefined && custom !== null && custom !== '' && !isNaN(custom)) {
      return parseFloat(custom);
    }
    return matchedById.defaultFee;
  }

  // ២. ស្វែងរកតាមឈ្មោះខ្មែរ ឬ អង់គ្លេស
  const matchedByName = PHNOM_PENH_KHANS.find(k => 
    k.nameKm === khanIdOrName || 
    clean.includes(k.nameEn.toLowerCase()) || 
    clean.includes(k.nameKm.replace(/^ខណ្ឌ/, '').trim())
  );

  if (matchedByName) {
    const custom = customRates?.[matchedByName.id];
    if (custom !== undefined && custom !== null && custom !== '' && !isNaN(custom)) {
      return parseFloat(custom);
    }
    return matchedByName.defaultFee;
  }

  return parseFloat(fallbackRate) || 1.50;
}
