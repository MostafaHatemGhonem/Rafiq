# Rafiq Backend — Django REST Framework (Modular Monolith)

الطبقة الخلفية لمنصة **رفيق** مبنية باستخدام **Django 5.2 + Django REST Framework + SimpleJWT + drf-spectacular** وتدعم **PostgreSQL** (محليًا أو عبر **Neon**) مع بديل **SQLite** تلقائي للتطوير المحلي السريع.

---

## التطبيقات الثمانية (`apps/`)

| التطبيق | المسؤولية |
| --- | --- |
| `apps.accounts` | المستخدمون (`UUID Custom User`)، الملف الشخصي، ومصادقة JWT مع إبطال الرموز عند الخروج. |
| `apps.groups` | المجموعات الخاصة، المنطقة الزمنية لكل مجموعة (`Group.timezone`)، الدعوات، الصلاحيات، ولوحة الإنجاز الجماعية المحمية بالخصوصية. |
| `apps.goals` | `GoalDefinition`، الأهداف المشتركة الإلزامية (`GroupGoal`)، والأهداف الشخصية الخاصة (`PersonalGoal`). |
| `apps.tracking` | سجلات الصلاة، القرآن، الأذكار، والعادات الإضافية (مملوكة للمستخدم بدون تكرار عبر المجموعات). |
| `apps.daily_review` | المراجعة اليومية الخاصة وتطبيق مهلة الـ 12 ساعة بعد نهاية اليوم حسب المنطقة الزمنية للمجموعة. |
| `apps.points` | سجل النقاط (`PointTransaction` بقيد `points > 0` ومنع التكرار)، الشارات، ولوحة الترتيب الاختيارية. |
| `apps.reminders` | التذكيرات الإيمانية الموثقة بآيات قرآنية وأحاديث صحيحة. |
| `apps.notifications` | الإشعارات داخل التطبيق وتفضيلات المستخدم وتنبيهات مهلة الـ 12 ساعة. |

---

## التشغيل المحلي (Local Setup)

### 1. إنشاء البيئة الافتراضية وتثبيت الحزم (في أول مرة فقط)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

### 2. إعداد متغيرات البيئة (اختياري)
- انسخ `.env.example` إلى `.env` إذا أردت تخصيص الإعدادات محليًا.
- يقرأ [config/settings.py](config/settings.py) تلقائيًا ملفات `.env` و `.env.local` سواء داخل `backend/` أو في المجلد الرئيسي للمشروع.
- إذا لم يُحدَّد `DATABASE_URL`، يعمل الخادم تلقائيًا بقاعدة **SQLite** (`backend/db.sqlite3`).

### 3. تطبيق الترحيلات والبيانات الأولية وتشغيل الخادم
```powershell
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_rafiq --with-demo
.\.venv\Scripts\python.exe manage.py runserver
```

---

## الروابط المفيدة محليًا

- **فحص صحة الخادم**: `http://127.0.0.1:8000/api/v1/health/`
- **Swagger UI التفاعلي**: `http://127.0.0.1:8000/api/docs/`
- **ReDoc**: `http://127.0.0.1:8000/api/redoc/`
- **لوحة تحكم Django Admin**: `http://127.0.0.1:8000/admin/`

---

## أوامر الصيانة والاختبار

```powershell
# تشغيل الاختبارات التكاملية الشاملة
.\.venv\Scripts\python.exe manage.py test apps.common.tests_integration --verbosity 2

# توليد والتحقق من مخطط OpenAPI 3
.\.venv\Scripts\python.exe manage.py spectacular --file openapi_schema.yaml --validate

# إرسال تنبيهات صباحية قبل إغلاق مهلة الـ 12 ساعة (مناسب للـ Cron Job)
.\.venv\Scripts\python.exe manage.py dispatch_grace_reminders
```

---

## متغيرات البيئة في الإنتاج (Render / Docker)

| المتغير | مثال / الوصف |
| --- | --- |
| `DJANGO_SECRET_KEY` | مفتاح سري طويل وعشوائي |
| `DJANGO_DEBUG` | `False` في الإنتاج |
| `DJANGO_ALLOWED_HOSTS` | `rafiq-api.onrender.com` |
| `DATABASE_URL` | رابط اتصال PostgreSQL (من Neon مثلًا مع `?sslmode=require`) |
| `CORS_ALLOWED_ORIGINS` | `https://rafiq.vercel.app,http://localhost:3000` |
| `DEFAULT_TIMEZONE` | `Africa/Cairo` (احتياطي للمستخدم المنفرد فقط؛ المجموعات تستخدم `Group.timezone`) |
