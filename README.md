# رفيق (Rafiq) — منصة للصحبة الصالحة والمتابعة اليومية للعبادات

> **«نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار»**

مشروع **رفيق** مبني وفق معمارية **Modular Monolith** المعتمدة في وثائق المشروع (`PRD v1.0` + `System Architecture v1.0` + `Database Design v0.1 -> v1.0`).

---

## هيكل المشروع الحالي

- `backend/` — تطبيق الخادم (**Django 5.2 + Django REST Framework + SimpleJWT + drf-spectacular**) مقسّم إلى 8 تطبيقات مستقلة المسؤوليات:
  - `apps/accounts` — الحسابات، الملفات الشخصية، ومصادقة JWT.
  - `apps/groups` — المجموعات الخاصة، المنطقة الزمنية لكل مجموعة، الدعوات، الصلاحيات، ولوحة التقدم الجماعية المحمية بالخصوصية.
  - `apps/goals` — تعريفات الأهداف القابلة لإعادة الاستخدام، الأهداف المشتركة الإلزامية، والأهداف الشخصية الخاصة.
  - `apps/tracking` — سجلات الصلوات الخمس، القرآن الكريم، الأذكار، والعادات الإضافية.
  - `apps/daily_review` — المراجعة اليومية الخاصة ومهلة السماح لمدة 12 ساعة بعد نهاية اليوم.
  - `apps/points` — سجل حركات النقاط (`Points Ledger`) والشارات ولوحة الترتيب الاختيارية دون أي خصم عقابي.
  - `apps/reminders` — التذكيرات الإيمانية الموثقة من القرآن الكريم والصحيحين.
  - `apps/notifications` — الإشعارات داخل التطبيق وتفضيلات المستخدم وتنبيهات المهلة.
- `docs/` — وثائق تصميم قاعدة البيانات التفصيلية (`Database_Design_v1.0.md`) ومرجع الواجهات (`API_Reference_v1.0.md`).
- `docker-compose.yml` — تشغيل PostgreSQL 16 والـ Backend الجاهز للإنتاج.

---

## التشغيل السريع محليًا (بدون الحاجة لتشغيل Docker)

يعمل المشروع محليًا مباشرة عبر SQLite تلقائيًا إذا لم يتم ضبط `DATABASE_URL`:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_rafiq --with-demo
.\.venv\Scripts\python.exe manage.py runserver
```

بعد التشغيل:
- **فحص حالة الخادم**: `http://127.0.0.1:8000/api/v1/health/`
- **واجهة التوثيق والتجربة التفاعلية (Swagger UI)**: `http://127.0.0.1:8000/api/docs/`
- **توثيق ReDoc**: `http://127.0.0.1:8000/api/redoc/`

### حسابات تجريبية جاهزة (بعد تشغيل `seed_rafiq --with-demo`)
كلمة المرور لجميع الحسابات التجريبية: `RafiqPassword123!`
- `ahmed@rafiq.app` (مدير مجموعة «رفقاء الفجر والقرآن»)
- `omar@rafiq.app` (عضو بالمجموعة)
- `yusuf@rafiq.app` (عضو بالمجموعة مع إخفاء الظهور من لوحة الترتيب)

---

## التشغيل باستخدام PostgreSQL و Docker Compose

```powershell
docker compose up --build -d
docker compose exec backend python manage.py seed_rafiq --with-demo
```

---

## تشغيل الاختبارات الآلية

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test apps.common.tests_integration --verbosity 2
```
