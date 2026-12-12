import { eq } from "drizzle-orm";
import { getDb, schema } from "./index";

const SYSTEM_GOAL_DEFINITIONS = [
  {
    code: "five_daily_prayers",
    name: "المحافظة على الصلوات الخمس",
    category: "prayer",
    trackingType: "prayer",
    trackingKey: "all_five",
    defaultUnit: "صلاة",
    defaultTargetValue: 5,
    description: "أداء الصلوات الخمس المفروضة يوميًا.",
  },
  {
    code: "five_prayers_on_time",
    name: "الصلوات الخمس في وقتها",
    category: "prayer",
    trackingType: "prayer",
    trackingKey: "all_five_on_time",
    defaultUnit: "صلاة",
    defaultTargetValue: 5,
    description: "الحرص على أداء الصلوات الخمس في أوقاتها.",
  },
  {
    code: "fajr_prayer",
    name: "صلاة الفجر",
    category: "prayer",
    trackingType: "prayer",
    trackingKey: "fajr",
    defaultUnit: "صلاة",
    defaultTargetValue: 1,
    description: "المحافظة على صلاة الفجر.",
  },
  {
    code: "congregation_prayers",
    name: "الصلاة في جماعة",
    category: "prayer",
    trackingType: "prayer",
    trackingKey: "congregation",
    defaultUnit: "صلاة",
    defaultTargetValue: 3,
    description: "المحافظة على شهود صلاة الجماعة.",
  },
  {
    code: "daily_quran_wird",
    name: "الورد القرآني اليومي",
    category: "quran",
    trackingType: "quran",
    trackingKey: "reading",
    defaultUnit: "صفحة",
    defaultTargetValue: 2,
    description: "قراءة الورد اليومي من القرآن الكريم.",
  },
  {
    code: "quran_memorization",
    name: "حفظ القرآن الكريم",
    category: "quran",
    trackingType: "quran",
    trackingKey: "memorization",
    defaultUnit: "صفحة",
    defaultTargetValue: 1,
    description: "حفظ نصيب يومي جديد من كتاب الله.",
  },
  {
    code: "quran_revision",
    name: "مراجعة المحفوظ من القرآن",
    category: "quran",
    trackingType: "quran",
    trackingKey: "revision",
    defaultUnit: "صفحة",
    defaultTargetValue: 2,
    description: "تعاهد المحفوظ من القرآن بالمراجعة المستمرة.",
  },
  {
    code: "morning_adhkar",
    name: "أذكار الصباح",
    category: "adhkar",
    trackingType: "adhkar",
    trackingKey: "morning",
    defaultUnit: "ورد",
    defaultTargetValue: 1,
    description: "المحافظة على أذكار الصباح المأثورة.",
  },
  {
    code: "evening_adhkar",
    name: "أذكار المساء",
    category: "adhkar",
    trackingType: "adhkar",
    trackingKey: "evening",
    defaultUnit: "ورد",
    defaultTargetValue: 1,
    description: "المحافظة على أذكار المساء المأثورة.",
  },
  {
    code: "after_prayer_adhkar",
    name: "أذكار ما بعد الصلاة",
    category: "adhkar",
    trackingType: "adhkar",
    trackingKey: "after_prayer",
    defaultUnit: "ورد",
    defaultTargetValue: 1,
    description: "الأذكار المشروعة دبر الصلوات المكتوبة.",
  },
  {
    code: "sleep_adhkar",
    name: "أذكار النوم",
    category: "adhkar",
    trackingType: "adhkar",
    trackingKey: "sleep",
    defaultUnit: "ورد",
    defaultTargetValue: 1,
    description: "ختم اليوم بأذكار النوم المأثورة.",
  },
  {
    code: "witr_prayer",
    name: "صلاة الوتر",
    category: "habit",
    trackingType: "custom",
    trackingKey: "",
    defaultUnit: "مرة",
    defaultTargetValue: 1,
    description: "ختم صلاة الليل بالوتر.",
  },
  {
    code: "qiyam_al_layl",
    name: "قيام الليل",
    category: "habit",
    trackingType: "custom",
    trackingKey: "",
    defaultUnit: "ركعة",
    defaultTargetValue: 2,
    description: "ركعات من قيام الليل ولو يسيرة.",
  },
  {
    code: "voluntary_fasting",
    name: "صيام التطوع",
    category: "habit",
    trackingType: "custom",
    trackingKey: "",
    defaultUnit: "يوم",
    defaultTargetValue: 1,
    description: "صيام النافلة كالاثنين والخميس أو الأيام البيض.",
  },
  {
    code: "daily_sadaqah",
    name: "الصدقة",
    category: "habit",
    trackingType: "custom",
    trackingKey: "",
    defaultUnit: "مرة",
    defaultTargetValue: 1,
    description: "بذل الصدقة ولو بالقليل المستمر.",
  },
  {
    code: "silat_al_rahim",
    name: "صلة الرحم",
    category: "habit",
    trackingType: "custom",
    trackingKey: "",
    defaultUnit: "مرة",
    defaultTargetValue: 1,
    description: "تفقد الوالدين والأقارب بالزيارة أو الاتصال.",
  },
  {
    code: "islamic_knowledge",
    name: "قراءة في العلم الشرعي",
    category: "habit",
    trackingType: "custom",
    trackingKey: "",
    defaultUnit: "دقيقة",
    defaultTargetValue: 15,
    description: "تخصيص وقت يومي للتفقه في الدين والتفسير والسيرة.",
  },
];

const SYSTEM_BADGES = [
  {
    code: "blessed_start",
    name: "بداية مباركة",
    description: "تسجيل أول نشاط عبادة على منصة رفيق.",
    icon: "sparkles",
    criteriaType: "first_activity",
    criteriaThreshold: 1,
    xpReward: 25,
  },
  {
    code: "prayers_35",
    name: "محافظ على الصلاة",
    description: "إتمام تسجيل 35 صلاة مفروضة.",
    icon: "mosque",
    criteriaType: "prayers_logged_count",
    criteriaThreshold: 35,
    xpReward: 50,
  },
  {
    code: "congregation_15",
    name: "شهود الجماعة",
    description: "أداء 15 صلاة في جماعة أو في المسجد.",
    icon: "users",
    criteriaType: "congregation_count",
    criteriaThreshold: 15,
    xpReward: 40,
  },
  {
    code: "quran_juz",
    name: "صاحب الورد القرآني",
    description: "إتمام قراءة 20 صفحة (جزء كامل) من القرآن الكريم.",
    icon: "book-open",
    criteriaType: "quran_total_pages",
    criteriaThreshold: 20,
    xpReward: 50,
  },
  {
    code: "adhkar_14",
    name: "الذاكرون الله كثيرًا",
    description: "إتمام 14 وردًا من الأذكار اليومية.",
    icon: "heart",
    criteriaType: "adhkar_completed_count",
    criteriaThreshold: 14,
    xpReward: 35,
  },
  {
    code: "daily_review_7",
    name: "محاسبة النفس",
    description: "إتمام المراجعة اليومية 7 مرات.",
    icon: "check-circle",
    criteriaType: "daily_reviews_count",
    criteriaThreshold: 7,
    xpReward: 40,
  },
];

const VERIFIED_SOURCES = [
  {
    code: "holy_quran",
    name: "القرآن الكريم",
    sourceType: "quran",
    authenticityNote: "النص القرآني بالرسم الإملائي الموثق مع السورة ورقم الآية.",
  },
  {
    code: "sahih_al_bukhari",
    name: "صحيح البخاري",
    sourceType: "hadith_collection",
    authenticityNote: "الجامع المسند الصحيح المختصر للإمام محمد بن إسماعيل البخاري.",
  },
  {
    code: "muttafaq_alayh",
    name: "متفق عليه (البخاري ومسلم)",
    sourceType: "hadith_collection",
    authenticityNote: "ما اتفق على روايته الإمامان البخاري ومسلم في صحيحيهما.",
  },
];

const VERIFIED_REMINDERS = [
  {
    code: "ayah_baqarah_238",
    contentType: "ayah",
    topic: "prayer",
    sourceCode: "holy_quran",
    arabicText: "حَافِظُوا عَلَى الصَّلَوَاتِ وَالصَّلَاةِ الْوُسْطَىٰ وَقُومُوا لِلَّهِ قَانِتِينَ",
    surahName: "البقرة",
    ayahNumber: "238",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "الصلاة عمود اليوم وميزانه؛ رتب يومك حول مواقيت الصلاة لا العكس.",
    displayOrder: 1,
  },
  {
    code: "ayah_nisa_103",
    contentType: "ayah",
    topic: "prayer",
    sourceCode: "holy_quran",
    arabicText: "إِنَّ الصَّلَاةَ كَانَتْ عَلَى الْمُؤْمِنِينَ كِتَابًا مَّوْقُوتًا",
    surahName: "النساء",
    ayahNumber: "103",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "بادر بالصلاة في أول وقتها تذق طمأنينة القلب وبركة الوقت.",
    displayOrder: 2,
  },
  {
    code: "ayah_asr_1_3",
    contentType: "ayah",
    topic: "time",
    sourceCode: "holy_quran",
    arabicText:
      "وَالْعَصْرِ ۝ إِنَّ الْإِنسَانَ لَفِي خُسْرٍ ۝ إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ",
    surahName: "العصر",
    ayahNumber: "1-3",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "النجاة في الجمع بين الإيمان والعمل الصالح والتواصي مع الصحبة الصالحة.",
    displayOrder: 3,
  },
  {
    code: "ayah_maidah_2",
    contentType: "ayah",
    topic: "companionship",
    sourceCode: "holy_quran",
    arabicText: "وَتَعَاوَنُوا عَلَى الْبِرِّ وَالتَّقْوَىٰ ۖ وَلَا تَعَاوَنُوا عَلَى الْإِثْمِ وَالْعُدْوَانِ",
    surahName: "المائدة",
    ayahNumber: "2",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "الرفيق الصالح يعينك إذا فترت ويذكّرك بالله إذا شغلتك الدنيا.",
    displayOrder: 4,
  },
  {
    code: "ayah_hashr_18",
    contentType: "ayah",
    topic: "hereafter",
    sourceCode: "holy_quran",
    arabicText:
      "يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ وَلْتَنظُرْ نَفْسٌ مَّا قَدَّمَتْ لِغَدٍ ۖ وَاتَّقُوا اللَّهَ ۚ إِنَّ اللَّهَ خَبِيرٌ بِمَا تَعْمَلُونَ",
    surahName: "الحشر",
    ayahNumber: "18",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "وقفة صادقة في نهاية اليوم لمراجعة ما قدمت لغدٍ تعينك على تدارك التقصير.",
    displayOrder: 5,
  },
  {
    code: "ayah_raad_28",
    contentType: "ayah",
    topic: "dhikr",
    sourceCode: "holy_quran",
    arabicText: "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ",
    surahName: "الرعد",
    ayahNumber: "28",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "أذكار الصباح والمساء حصنٌ للقلب وسكينة في زحام اليوم.",
    displayOrder: 6,
  },
  {
    code: "ayah_nur_31",
    contentType: "ayah",
    topic: "repentance",
    sourceCode: "holy_quran",
    arabicText: "وَتُوبُوا إِلَى اللَّهِ جَمِيعًا أَيُّهَ الْمُؤْمِنُونَ لَعَلَّكُمْ تُفْلِحُونَ",
    surahName: "النور",
    ayahNumber: "31",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "مهما وقع من تقصير، لا تيأس؛ جدّد التوبة وابدأ من اللحظة الحالية.",
    displayOrder: 7,
  },
  {
    code: "hadith_adwamuha",
    contentType: "hadith",
    topic: "time",
    sourceCode: "muttafaq_alayh",
    arabicText: "قال رسول الله ﷺ: «أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ تَعَالَى أَدْوَمُهَا وَإِنْ قَلَّ»",
    surahName: "",
    ayahNumber: "",
    hadithReference: "صحيح البخاري (6464) وصحيح مسلم (783)",
    hadithGrade: "متفق عليه",
    reflectionPrompt: "القليل الدائم خير من الكثير المنقطع؛ حافظ على وردك اليومي وإن كان صفحتين.",
    displayOrder: 8,
  },
  {
    code: "hadith_nimatan",
    contentType: "hadith",
    topic: "time",
    sourceCode: "sahih_al_bukhari",
    arabicText: "قال النبي ﷺ: «نِعْمَتَانِ مَغْبُونٌ فِيهِمَا كَثِيرٌ مِنَ النَّاسِ: الصِّحَّةُ وَالْفَرَاغُ»",
    surahName: "",
    ayahNumber: "",
    hadithReference: "صحيح البخاري (6412)",
    hadithGrade: "صحيح",
    reflectionPrompt: "اغتنم عافيتك وساعات يومك فيما ينفعك في آخرتك.",
    displayOrder: 9,
  },
  {
    code: "hadith_dhikr_life",
    contentType: "hadith",
    topic: "dhikr",
    sourceCode: "sahih_al_bukhari",
    arabicText:
      "قال النبي ﷺ: «مَثَلُ الَّذِي يَذْكُرُ رَبَّهُ وَالَّذِي لَا يَذْكُرُ رَبَّهُ، مَثَلُ الْحَيِّ وَالْمَيِّتِ»",
    surahName: "",
    ayahNumber: "",
    hadithReference: "صحيح البخاري (6407)",
    hadithGrade: "صحيح",
    reflectionPrompt: "اجعل لسانك رطبًا بذكر الله في طريقك وعملك.",
    displayOrder: 10,
  },
  {
    code: "ayah_baqarah_153",
    contentType: "ayah",
    topic: "prayer",
    sourceCode: "holy_quran",
    arabicText:
      "يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ ۚ إِنَّ اللَّهَ مَعَ الصَّابِرِينَ",
    surahName: "البقرة",
    ayahNumber: "153",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "استعن بالصبر والصلاة عندما يثقل عليك يومك.",
    displayOrder: 11,
  },
  {
    code: "ayah_al_imran_134",
    contentType: "ayah",
    topic: "companionship",
    sourceCode: "holy_quran",
    arabicText:
      "الَّذِينَ يُنْفِقُونَ فِي السَّرَّاءِ وَالضَّرَّاءِ وَالْكَاظِمِينَ الْغَيْظَ وَالْعَافِينَ عَنِ النَّاسِ ۗ وَاللَّهُ يُحِبُّ الْمُحْسِنِينَ",
    surahName: "آل عمران",
    ayahNumber: "134",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "درّب نفسك على كظم الغيظ والعفو والإحسان إلى الناس.",
    displayOrder: 12,
  },
  {
    code: "ayah_raad_11",
    contentType: "ayah",
    topic: "repentance",
    sourceCode: "holy_quran",
    arabicText:
      "لَهُ مُعَقِّبَاتٌ مِنْ بَيْنِ يَدَيْهِ وَمِنْ خَلْفِهِ يَحْفَظُونَهُ مِنْ أَمْرِ اللَّهِ ۗ إِنَّ اللَّهَ لَا يُغَيِّرُ مَا بِقَوْمٍ حَتَّىٰ يُغَيِّرُوا مَا بِأَنْفُسِهِمْ ۗ وَإِذَا أَرَادَ اللَّهُ بِقَوْمٍ سُوءًا فَلَا مَرَدَّ لَهُ ۚ وَمَا لَهُمْ مِنْ دُونِهِ مِنْ وَالٍ",
    surahName: "الرعد",
    ayahNumber: "11",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "ابدأ بخطوة عملية لإصلاح ما تستطيع تغييره في نفسك.",
    displayOrder: 13,
  },
  {
    code: "ayah_nahl_97",
    contentType: "ayah",
    topic: "time",
    sourceCode: "holy_quran",
    arabicText:
      "مَنْ عَمِلَ صَالِحًا مِنْ ذَكَرٍ أَوْ أُنْثَىٰ وَهُوَ مُؤْمِنٌ فَلَنُحْيِيَنَّهُ حَيَاةً طَيِّبَةً ۖ وَلَنَجْزِيَنَّهُمْ أَجْرَهُمْ بِأَحْسَنِ مَا كَانُوا يَعْمَلُونَ",
    surahName: "النحل",
    ayahNumber: "97",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "اجعل الإيمان والعمل الصالح حاضرَين في تفاصيل يومك.",
    displayOrder: 14,
  },
  {
    code: "ayah_zumar_53",
    contentType: "ayah",
    topic: "repentance",
    sourceCode: "holy_quran",
    arabicText:
      "قُلْ يَا عِبَادِيَ الَّذِينَ أَسْرَفُوا عَلَىٰ أَنْفُسِهِمْ لَا تَقْنَطُوا مِنْ رَحْمَةِ اللَّهِ ۚ إِنَّ اللَّهَ يَغْفِرُ الذُّنُوبَ جَمِيعًا ۚ إِنَّهُ هُوَ الْغَفُورُ الرَّحِيمُ",
    surahName: "الزمر",
    ayahNumber: "53",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "لا تدع التقصير يمنعك من التوبة والرجوع إلى الله.",
    displayOrder: 15,
  },
  {
    code: "ayah_hujurat_10",
    contentType: "ayah",
    topic: "companionship",
    sourceCode: "holy_quran",
    arabicText:
      "إِنَّمَا الْمُؤْمِنُونَ إِخْوَةٌ فَأَصْلِحُوا بَيْنَ أَخَوَيْكُمْ ۚ وَاتَّقُوا اللَّهَ لَعَلَّكُمْ تُرْحَمُونَ",
    surahName: "الحجرات",
    ayahNumber: "10",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "كن سببًا في الإصلاح، وأحسن إلى إخوانك.",
    displayOrder: 16,
  },
  {
    code: "ayah_ankabut_45",
    contentType: "ayah",
    topic: "dhikr",
    sourceCode: "holy_quran",
    arabicText:
      "اتْلُ مَا أُوحِيَ إِلَيْكَ مِنَ الْكِتَابِ وَأَقِمِ الصَّلَاةَ ۖ إِنَّ الصَّلَاةَ تَنْهَىٰ عَنِ الْفَحْشَاءِ وَالْمُنْكَرِ ۗ وَلَذِكْرُ اللَّهِ أَكْبَرُ ۗ وَاللَّهُ يَعْلَمُ مَا تَصْنَعُونَ",
    surahName: "العنكبوت",
    ayahNumber: "45",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "حافظ على الصلاة واستحضر أثرها في سلوكك وذكرك لله.",
    displayOrder: 17,
  },
  {
    code: "ayah_al_imran_185",
    contentType: "ayah",
    topic: "hereafter",
    sourceCode: "holy_quran",
    arabicText:
      "كُلُّ نَفْسٍ ذَائِقَةُ الْمَوْتِ ۗ وَإِنَّمَا تُوَفَّوْنَ أُجُورَكُمْ يَوْمَ الْقِيَامَةِ ۖ فَمَنْ زُحْزِحَ عَنِ النَّارِ وَأُدْخِلَ الْجَنَّةَ فَقَدْ فَازَ ۗ وَمَا الْحَيَاةُ الدُّنْيَا إِلَّا مَتَاعُ الْغُرُورِ",
    surahName: "آل عمران",
    ayahNumber: "185",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "تذكّر الآخرة عند ترتيب أولويات يومك.",
    displayOrder: 18,
  },
  {
    code: "ayah_jumuah_9",
    contentType: "ayah",
    topic: "prayer",
    sourceCode: "holy_quran",
    arabicText:
      "يَا أَيُّهَا الَّذِينَ آمَنُوا إِذَا نُودِيَ لِلصَّلَاةِ مِنْ يَوْمِ الْجُمُعَةِ فَاسْعَوْا إِلَىٰ ذِكْرِ اللَّهِ وَذَرُوا الْبَيْعَ ۚ ذَٰلِكُمْ خَيْرٌ لَكُمْ إِنْ كُنْتُمْ تَعْلَمُونَ",
    surahName: "الجمعة",
    ayahNumber: "9",
    hadithReference: "",
    hadithGrade: "",
    reflectionPrompt: "عند نداء الجمعة، بادر إلى ذكر الله واترك ما يشغلك.",
    displayOrder: 19,
  },
];

export async function seedRafiqCoreData() {
  const db = getDb();

  for (const item of SYSTEM_GOAL_DEFINITIONS) {
    await db
      .insert(schema.goalDefinitions)
      .values({ ...item, isSystem: true })
      .onConflictDoUpdate({
        target: schema.goalDefinitions.code,
        set: {
          name: item.name,
          category: item.category,
          trackingType: item.trackingType,
          trackingKey: item.trackingKey,
          defaultUnit: item.defaultUnit,
          defaultTargetValue: item.defaultTargetValue,
          description: item.description,
          isSystem: true,
        },
      });
  }

  for (const badge of SYSTEM_BADGES) {
    await db
      .insert(schema.badges)
      .values({ ...badge, isActive: true })
      .onConflictDoUpdate({
        target: schema.badges.code,
        set: {
          name: badge.name,
          description: badge.description,
          icon: badge.icon,
          criteriaType: badge.criteriaType,
          criteriaThreshold: badge.criteriaThreshold,
          xpReward: badge.xpReward,
          isActive: true,
        },
      });
  }

  const sourceIdByCode: Record<string, string> = {};
  for (const src of VERIFIED_SOURCES) {
    await db
      .insert(schema.reminderSources)
      .values({ ...src, isVerified: true })
      .onConflictDoUpdate({
        target: schema.reminderSources.code,
        set: {
          name: src.name,
          sourceType: src.sourceType,
          authenticityNote: src.authenticityNote,
          isVerified: true,
        },
      });
    const [row] = await db
      .select({ id: schema.reminderSources.id })
      .from(schema.reminderSources)
      .where(eq(schema.reminderSources.code, src.code))
      .limit(1);
    sourceIdByCode[src.code] = row.id;
  }

  for (const rem of VERIFIED_REMINDERS) {
    const sourceId = sourceIdByCode[rem.sourceCode];
    await db
      .insert(schema.reminders)
      .values({
        code: rem.code,
        contentType: rem.contentType,
        topic: rem.topic,
        arabicText: rem.arabicText,
        sourceId,
        surahName: rem.surahName,
        ayahNumber: rem.ayahNumber,
        hadithReference: rem.hadithReference,
        hadithGrade: rem.hadithGrade,
        reflectionPrompt: rem.reflectionPrompt,
        isVerified: true,
        isActive: true,
        displayOrder: rem.displayOrder,
      })
      .onConflictDoUpdate({
        target: schema.reminders.code,
        set: {
          arabicText: rem.arabicText,
          sourceId,
          surahName: rem.surahName,
          ayahNumber: rem.ayahNumber,
          hadithReference: rem.hadithReference,
          hadithGrade: rem.hadithGrade,
          reflectionPrompt: rem.reflectionPrompt,
          isVerified: true,
          isActive: true,
          displayOrder: rem.displayOrder,
        },
      });
  }

  return {
    goalDefinitions: SYSTEM_GOAL_DEFINITIONS.length,
    badges: SYSTEM_BADGES.length,
    reminders: VERIFIED_REMINDERS.length,
  };
}

// Direct CLI execution via `bun run src/server/db/seed.ts`
if (require.main === module) {
  seedRafiqCoreData()
    .then((res) => {
      console.log(
        `Seeded Rafiq core data on Neon PostgreSQL: ${res.goalDefinitions} GoalDefinitions, ${res.badges} Badges, ${res.reminders} verified Islamic Reminders.`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
