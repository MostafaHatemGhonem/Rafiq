"""
Idempotent seed command for Rafiq Backend:
- Seeds reusable system GoalDefinitions (Prayers, Quran, Adhkar, Habits).
- Seeds motivational Badges.
- Seeds verified Islamic ReminderSources & Reminders (authentic Quranic verses & Sahih Hadiths).
- With `--with-demo`, also creates demo accounts, a private group, shared/personal goals, and sample logs.
"""
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.accounts.models import User
from apps.accounts.services import register_user
from apps.common.timezones import get_local_today
from apps.goals.models import GoalDefinition
from apps.goals.services import create_group_goal, create_personal_goal
from apps.groups.models import Group
from apps.groups.services import create_group, join_group_by_code
from apps.points.models import Badge
from apps.reminders.models import Reminder, ReminderSource
from apps.tracking.models import AdhkarCategory, PrayerName, PrayerStatus, QuranRecord
from apps.tracking.services import (
    upsert_adhkar_record,
    upsert_habit_record,
    upsert_prayer_record,
    upsert_quran_record,
)

SYSTEM_GOAL_DEFINITIONS = [
    {
        "code": "five_daily_prayers",
        "name": "المحافظة على الصلوات الخمس",
        "category": GoalDefinition.Category.PRAYER,
        "tracking_type": GoalDefinition.TrackingType.PRAYER,
        "tracking_key": "all_five",
        "default_unit": "صلاة",
        "default_target_value": 5,
        "description": "أداء الصلوات الخمس المفروضة يوميًا.",
    },
    {
        "code": "five_prayers_on_time",
        "name": "الصلوات الخمس في وقتها",
        "category": GoalDefinition.Category.PRAYER,
        "tracking_type": GoalDefinition.TrackingType.PRAYER,
        "tracking_key": "all_five_on_time",
        "default_unit": "صلاة",
        "default_target_value": 5,
        "description": "الحرص على أداء الصلوات الخمس في أوقاتها.",
    },
    {
        "code": "fajr_prayer",
        "name": "صلاة الفجر",
        "category": GoalDefinition.Category.PRAYER,
        "tracking_type": GoalDefinition.TrackingType.PRAYER,
        "tracking_key": "fajr",
        "default_unit": "صلاة",
        "default_target_value": 1,
        "description": "المحافظة على صلاة الفجر.",
    },
    {
        "code": "congregation_prayers",
        "name": "الصلاة في جماعة",
        "category": GoalDefinition.Category.PRAYER,
        "tracking_type": GoalDefinition.TrackingType.PRAYER,
        "tracking_key": "congregation",
        "default_unit": "صلاة",
        "default_target_value": 3,
        "description": "المحافظة على شهود صلاة الجماعة.",
    },
    {
        "code": "daily_quran_wird",
        "name": "الورد القرآني اليومي",
        "category": GoalDefinition.Category.QURAN,
        "tracking_type": GoalDefinition.TrackingType.QURAN,
        "tracking_key": "reading",
        "default_unit": "صفحة",
        "default_target_value": 2,
        "description": "قراءة الورد اليومي من القرآن الكريم.",
    },
    {
        "code": "quran_memorization",
        "name": "حفظ القرآن الكريم",
        "category": GoalDefinition.Category.QURAN,
        "tracking_type": GoalDefinition.TrackingType.QURAN,
        "tracking_key": "memorization",
        "default_unit": "صفحة",
        "default_target_value": 1,
        "description": "حفظ نصيب يومي جديد من كتاب الله.",
    },
    {
        "code": "quran_revision",
        "name": "مراجعة المحفوظ من القرآن",
        "category": GoalDefinition.Category.QURAN,
        "tracking_type": GoalDefinition.TrackingType.QURAN,
        "tracking_key": "revision",
        "default_unit": "صفحة",
        "default_target_value": 2,
        "description": "تعاهد المحفوظ من القرآن بالمراجعة المستمرة.",
    },
    {
        "code": "morning_adhkar",
        "name": "أذكار الصباح",
        "category": GoalDefinition.Category.ADHKAR,
        "tracking_type": GoalDefinition.TrackingType.ADHKAR,
        "tracking_key": "morning",
        "default_unit": "ورد",
        "default_target_value": 1,
        "description": "المحافظة على أذكار الصباح المأثورة.",
    },
    {
        "code": "evening_adhkar",
        "name": "أذكار المساء",
        "category": GoalDefinition.Category.ADHKAR,
        "tracking_type": GoalDefinition.TrackingType.ADHKAR,
        "tracking_key": "evening",
        "default_unit": "ورد",
        "default_target_value": 1,
        "description": "المحافظة على أذكار المساء المأثورة.",
    },
    {
        "code": "after_prayer_adhkar",
        "name": "أذكار ما بعد الصلاة",
        "category": GoalDefinition.Category.ADHKAR,
        "tracking_type": GoalDefinition.TrackingType.ADHKAR,
        "tracking_key": "after_prayer",
        "default_unit": "ورد",
        "default_target_value": 1,
        "description": "الأذكار المشروعة دبر الصلوات المكتوبة.",
    },
    {
        "code": "sleep_adhkar",
        "name": "أذكار النوم",
        "category": GoalDefinition.Category.ADHKAR,
        "tracking_type": GoalDefinition.TrackingType.ADHKAR,
        "tracking_key": "sleep",
        "default_unit": "ورد",
        "default_target_value": 1,
        "description": "ختم اليوم بأذكار النوم المأثورة.",
    },
    {
        "code": "witr_prayer",
        "name": "صلاة الوتر",
        "category": GoalDefinition.Category.HABIT,
        "tracking_type": GoalDefinition.TrackingType.CUSTOM,
        "tracking_key": "",
        "default_unit": "مرة",
        "default_target_value": 1,
        "description": "ختم صلاة الليل بالوتر.",
    },
    {
        "code": "qiyam_al_layl",
        "name": "قيام الليل",
        "category": GoalDefinition.Category.HABIT,
        "tracking_type": GoalDefinition.TrackingType.CUSTOM,
        "tracking_key": "",
        "default_unit": "ركعة",
        "default_target_value": 2,
        "description": "ركعات من قيام الليل ولو يسيرة.",
    },
    {
        "code": "voluntary_fasting",
        "name": "صيام التطوع",
        "category": GoalDefinition.Category.HABIT,
        "tracking_type": GoalDefinition.TrackingType.CUSTOM,
        "tracking_key": "",
        "default_unit": "يوم",
        "default_target_value": 1,
        "description": "صيام النافلة كالاثنين والخميس أو الأيام البيض.",
    },
    {
        "code": "daily_sadaqah",
        "name": "الصدقة",
        "category": GoalDefinition.Category.HABIT,
        "tracking_type": GoalDefinition.TrackingType.CUSTOM,
        "tracking_key": "",
        "default_unit": "مرة",
        "default_target_value": 1,
        "description": "بذل الصدقة ولو بالقليل المستمر.",
    },
    {
        "code": "silat_al_rahim",
        "name": "صلة الرحم",
        "category": GoalDefinition.Category.HABIT,
        "tracking_type": GoalDefinition.TrackingType.CUSTOM,
        "tracking_key": "",
        "default_unit": "مرة",
        "default_target_value": 1,
        "description": "تفقد الوالدين والأقارب بالزيارة أو الاتصال.",
    },
    {
        "code": "islamic_knowledge",
        "name": "قراءة في العلم الشرعي",
        "category": GoalDefinition.Category.HABIT,
        "tracking_type": GoalDefinition.TrackingType.CUSTOM,
        "tracking_key": "",
        "default_unit": "دقيقة",
        "default_target_value": 15,
        "description": "تخصيص وقت يومي للتفقه في الدين والتفسير والسيرة.",
    },
]

SYSTEM_BADGES = [
    {
        "code": "blessed_start",
        "name": "بداية مباركة",
        "description": "تسجيل أول نشاط عبادة على منصة رفيق.",
        "icon": "sparkles",
        "criteria_type": Badge.CriteriaType.FIRST_ACTIVITY,
        "criteria_threshold": 1,
        "xp_reward": 25,
    },
    {
        "code": "prayers_35",
        "name": "محافظ على الصلاة",
        "description": "إتمام تسجيل 35 صلاة مفروضة.",
        "icon": "mosque",
        "criteria_type": Badge.CriteriaType.PRAYERS_LOGGED_COUNT,
        "criteria_threshold": 35,
        "xp_reward": 50,
    },
    {
        "code": "congregation_15",
        "name": "شهود الجماعة",
        "description": "أداء 15 صلاة في جماعة أو في المسجد.",
        "icon": "users",
        "criteria_type": Badge.CriteriaType.CONGREGATION_COUNT,
        "criteria_threshold": 15,
        "xp_reward": 40,
    },
    {
        "code": "quran_juz",
        "name": "صاحب الورد القرآني",
        "description": "إتمام قراءة 20 صفحة (جزء كامل) من القرآن الكريم.",
        "icon": "book-open",
        "criteria_type": Badge.CriteriaType.QURAN_TOTAL_PAGES,
        "criteria_threshold": 20,
        "xp_reward": 50,
    },
    {
        "code": "adhkar_14",
        "name": "الذاكرون الله كثيرًا",
        "description": "إتمام 14 وردًا من الأذكار اليومية.",
        "icon": "heart",
        "criteria_type": Badge.CriteriaType.ADHKAR_COMPLETED_COUNT,
        "criteria_threshold": 14,
        "xp_reward": 35,
    },
    {
        "code": "daily_review_7",
        "name": "محاسبة النفس",
        "description": "إتمام المراجعة اليومية 7 مرات.",
        "icon": "check-circle",
        "criteria_type": Badge.CriteriaType.DAILY_REVIEWS_COUNT,
        "criteria_threshold": 7,
        "xp_reward": 40,
    },
]

VERIFIED_SOURCES = [
    {
        "code": "holy_quran",
        "name": "القرآن الكريم",
        "source_type": ReminderSource.SourceType.QURAN,
        "authenticity_note": "النص القرآني بالرسم الإملائي الموثق مع السورة ورقم الآية.",
    },
    {
        "code": "sahih_al_bukhari",
        "name": "صحيح البخاري",
        "source_type": ReminderSource.SourceType.HADITH_COLLECTION,
        "authenticity_note": "الجامع المسند الصحيح المختصر للإمام محمد بن إسماعيل البخاري.",
    },
    {
        "code": "muttafaq_alayh",
        "name": "متفق عليه (البخاري ومسلم)",
        "source_type": ReminderSource.SourceType.HADITH_COLLECTION,
        "authenticity_note": "ما اتفق على روايته الإمامان البخاري ومسلم في صحيحيهما.",
    },
]

VERIFIED_REMINDERS = [
    {
        "code": "ayah_baqarah_238",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.PRAYER,
        "source_code": "holy_quran",
        "arabic_text": "حَافِظُوا عَلَى الصَّلَوَاتِ وَالصَّلَاةِ الْوُسْطَىٰ وَقُومُوا لِلَّهِ قَانِتِينَ",
        "surah_name": "البقرة",
        "ayah_number": "238",
        "reflection_prompt": "الصلاة عمود اليوم وميزانه؛ رتب يومك حول مواقيت الصلاة لا العكس.",
        "display_order": 1,
    },
    {
        "code": "ayah_nisa_103",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.PRAYER,
        "source_code": "holy_quran",
        "arabic_text": "إِنَّ الصَّلَاةَ كَانَتْ عَلَى الْمُؤْمِنِينَ كِتَابًا مَّوْقُوتًا",
        "surah_name": "النساء",
        "ayah_number": "103",
        "reflection_prompt": "بادر بالصلاة في أول وقتها تذق طمأنينة القلب وبركة الوقت.",
        "display_order": 2,
    },
    {
        "code": "ayah_asr_1_3",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.TIME,
        "source_code": "holy_quran",
        "arabic_text": "وَالْعَصْرِ ۝ إِنَّ الْإِنسَانَ لَفِي خُسْرٍ ۝ إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ",
        "surah_name": "العصر",
        "ayah_number": "1-3",
        "reflection_prompt": "النجاة في الجمع بين الإيمان والعمل الصالح والتواصي مع الصحبة الصالحة.",
        "display_order": 3,
    },
    {
        "code": "ayah_maidah_2",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.COMPANIONSHIP,
        "source_code": "holy_quran",
        "arabic_text": "وَتَعَاوَنُوا عَلَى الْبِرِّ وَالتَّقْوَىٰ ۖ وَلَا تَعَاوَنُوا عَلَى الْإِثْمِ وَالْعُدْوَانِ",
        "surah_name": "المائدة",
        "ayah_number": "2",
        "reflection_prompt": "الرفيق الصالح يعينك إذا فترت ويذكّرك بالله إذا شغلتك الدنيا.",
        "display_order": 4,
    },
    {
        "code": "ayah_hashr_18",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.HEREAFTER,
        "source_code": "holy_quran",
        "arabic_text": "يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ وَلْتَنظُرْ نَفْسٌ مَّا قَدَّمَتْ لِغَدٍ ۖ وَاتَّقُوا اللَّهَ ۚ إِنَّ اللَّهَ خَبِيرٌ بِمَا تَعْمَلُونَ",
        "surah_name": "الحشر",
        "ayah_number": "18",
        "reflection_prompt": "وقفة صادقة في نهاية اليوم لمراجعة ما قدمت لغدٍ تعينك على تدارك التقصير.",
        "display_order": 5,
    },
    {
        "code": "ayah_raad_28",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.DHIKR,
        "source_code": "holy_quran",
        "arabic_text": "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ",
        "surah_name": "الرعد",
        "ayah_number": "28",
        "reflection_prompt": "أذكار الصباح والمساء حصنٌ للقلب وسكينة في زحام اليوم.",
        "display_order": 6,
    },
    {
        "code": "ayah_nur_31",
        "content_type": Reminder.ContentType.AYAH,
        "topic": Reminder.Topic.REPENTANCE,
        "source_code": "holy_quran",
        "arabic_text": "وَتُوبُوا إِلَى اللَّهِ جَمِيعًا أَيُّهَ الْمُؤْمِنُونَ لَعَلَّكُمْ تُفْلِحُونَ",
        "surah_name": "النور",
        "ayah_number": "31",
        "reflection_prompt": "مهما وقع من تقصير، لا تيأس؛ جدّد التوبة وابدأ من اللحظة الحالية.",
        "display_order": 7,
    },
    {
        "code": "hadith_adwamuha",
        "content_type": Reminder.ContentType.HADITH,
        "topic": Reminder.Topic.TIME,
        "source_code": "muttafaq_alayh",
        "arabic_text": "قال رسول الله ﷺ: «أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ تَعَالَى أَدْوَمُهَا وَإِنْ قَلَّ»",
        "hadith_reference": "صحيح البخاري (6464) وصحيح مسلم (783)",
        "hadith_grade": "متفق عليه",
        "reflection_prompt": "القليل الدائم خير من الكثير المنقطع؛ حافظ على وردك اليومي وإن كان صفحتين.",
        "display_order": 8,
    },
    {
        "code": "hadith_nimatan",
        "content_type": Reminder.ContentType.HADITH,
        "topic": Reminder.Topic.TIME,
        "source_code": "sahih_al_bukhari",
        "arabic_text": "قال النبي ﷺ: «نِعْمَتَانِ مَغْبُونٌ فِيهِمَا كَثِيرٌ مِنَ النَّاسِ: الصِّحَّةُ وَالْفَرَاغُ»",
        "hadith_reference": "صحيح البخاري (6412)",
        "hadith_grade": "صحيح",
        "reflection_prompt": "اغتنم عافيتك وساعات يومك فيما ينفعك في آخرتك.",
        "display_order": 9,
    },
    {
        "code": "hadith_dhikr_life",
        "content_type": Reminder.ContentType.HADITH,
        "topic": Reminder.Topic.DHIKR,
        "source_code": "sahih_al_bukhari",
        "arabic_text": "قال النبي ﷺ: «مَثَلُ الَّذِي يَذْكُرُ رَبَّهُ وَالَّذِي لَا يَذْكُرُ رَبَّهُ، مَثَلُ الْحَيِّ وَالْمَيِّتِ»",
        "hadith_reference": "صحيح البخاري (6407)",
        "hadith_grade": "صحيح",
        "reflection_prompt": "اجعل لسانك رطبًا بذكر الله في طريقك وعملك.",
        "display_order": 10,
    },
]


class Command(BaseCommand):
    help = "Seed verified Islamic reminders, system GoalDefinitions, Badges, and optional demo data."

    def add_arguments(self, parser):
        parser.add_argument(
            "--with-demo",
            action="store_true",
            help="Also create demo users, a sample private group, goals, and worship tracking data.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        for item in SYSTEM_GOAL_DEFINITIONS:
            GoalDefinition.objects.update_or_create(
                code=item["code"],
                defaults={**item, "is_system": True},
            )
        self.stdout.write(
            self.style.SUCCESS(f"Seeded {len(SYSTEM_GOAL_DEFINITIONS)} system GoalDefinitions.")
        )

        for badge_item in SYSTEM_BADGES:
            Badge.objects.update_or_create(
                code=badge_item["code"],
                defaults={**badge_item, "is_active": True},
            )
        self.stdout.write(self.style.SUCCESS(f"Seeded {len(SYSTEM_BADGES)} Badges."))

        sources_by_code = {}
        for src_item in VERIFIED_SOURCES:
            src, _ = ReminderSource.objects.update_or_create(
                code=src_item["code"],
                defaults={**src_item, "is_verified": True},
            )
            sources_by_code[src.code] = src

        for rem_item in VERIFIED_REMINDERS:
            data = dict(rem_item)
            src_code = data.pop("source_code")
            rem, _ = Reminder.objects.update_or_create(
                code=data["code"],
                defaults={
                    **data,
                    "source": sources_by_code[src_code],
                    "is_verified": True,
                    "is_active": True,
                },
            )
            rem.full_clean()
            rem.save()
        self.stdout.write(
            self.style.SUCCESS(f"Seeded {len(VERIFIED_REMINDERS)} verified Islamic Reminders.")
        )

        if options["with_demo"]:
            self._seed_demo_data()

    def _seed_demo_data(self):
        if User.objects.filter(email="ahmed@rafiq.app").exists():
            self.stdout.write(self.style.WARNING("Demo data already exists; skipping demo creation."))
            return

        ahmed = register_user(
            email="ahmed@rafiq.app",
            username="ahmed",
            full_name="أحمد المنصور",
            password="RafiqPassword123!",
            default_timezone="Africa/Cairo",
            show_on_leaderboard=True,
        )
        omar = register_user(
            email="omar@rafiq.app",
            username="omar",
            full_name="عمر الفاروق",
            password="RafiqPassword123!",
            default_timezone="Africa/Cairo",
            show_on_leaderboard=True,
        )
        yusuf = register_user(
            email="yusuf@rafiq.app",
            username="yusuf",
            full_name="يوسف الصديق",
            password="RafiqPassword123!",
            default_timezone="Africa/Cairo",
            show_on_leaderboard=False,  # Opted out of leaderboard to demonstrate privacy!
        )

        group: Group = create_group(
            creator=ahmed,
            name="رفقاء الفجر والقرآن",
            description="نتعاون على المحافظة على الصلوات الخمس والورد القرآني وأذكار الصباح والمساء.",
            timezone_name="Africa/Cairo",
            enable_leaderboard=True,
            enable_congregation_bonus=True,
        )
        join_group_by_code(user=omar, code=group.invite_code)
        join_group_by_code(user=yusuf, code=group.invite_code)

        prayers_def = GoalDefinition.objects.get(code="five_daily_prayers")
        quran_def = GoalDefinition.objects.get(code="daily_quran_wird")
        morning_def = GoalDefinition.objects.get(code="morning_adhkar")
        witr_def = GoalDefinition.objects.get(code="witr_prayer")

        create_group_goal(group=group, actor=ahmed, goal_definition_id=prayers_def.id, target_value=5)
        create_group_goal(group=group, actor=ahmed, goal_definition_id=quran_def.id, target_value=2)
        create_group_goal(group=group, actor=ahmed, goal_definition_id=morning_def.id, target_value=1)

        create_personal_goal(user=ahmed, goal_definition_id=witr_def.id, target_value=1)

        today = get_local_today(group.timezone)
        for prayer in [
            PrayerName.FAJR,
            PrayerName.DHUHR,
            PrayerName.ASR,
            PrayerName.MAGHRIB,
            PrayerName.ISHA,
        ]:
            upsert_prayer_record(
                user=ahmed,
                record_date=today,
                prayer=prayer,
                status=PrayerStatus.ON_TIME,
                in_congregation=True,
                group=group,
            )
        upsert_quran_record(
            user=ahmed,
            record_date=today,
            record_type=QuranRecord.RecordType.READING,
            status=QuranRecord.Status.COMPLETED,
            pages_count=Decimal("3.00"),
            from_surah="الكهف",
            from_ayah=1,
            to_surah="الكهف",
            to_ayah=27,
            group=group,
        )
        upsert_adhkar_record(
            user=ahmed,
            record_date=today,
            category=AdhkarCategory.MORNING,
            group=group,
        )
        upsert_habit_record(
            user=ahmed,
            record_date=today,
            goal_definition_id=witr_def.id,
            group=group,
        )

        for prayer in [PrayerName.FAJR, PrayerName.DHUHR, PrayerName.ASR]:
            upsert_prayer_record(
                user=omar,
                record_date=today,
                prayer=prayer,
                status=PrayerStatus.ON_TIME,
                group=group,
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded demo users (ahmed@rafiq.app, omar@rafiq.app, yusuf@rafiq.app) "
                f"and group '{group.name}' (invite_code={group.invite_code})."
            )
        )
