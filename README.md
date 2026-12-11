# رفيق (Rafiq) — منصة للصحبة الصالحة والمتابعة اليومية للعبادات

> **«نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار»**

**رفيق** هو تطبيق ويب متجاوب وقابل للتثبيت كتطبيق هاتف (**PWA**) يساعد الأفراد ومجموعات الأصدقاء على بناء عادات عبادة مستدامة (الصلوات الخمس، الورد القرآني، الأذكار، الأهداف المشتركة والشخصية، والمراجعة اليومية بمهلة 12 ساعة) مع التزام كامل بالخصوصية (**Privacy by Design**).

---

## هيكل المشروع (Monorepo)

| المجلد / الملف | الوصف | دليل التشغيل التفصيلي |
| --- | --- | --- |
| `backend/` | خادم **Django 5.2 + Django REST Framework** (معمارية Modular Monolith من 8 تطبيقات + JWT + OpenAPI/Swagger) | [backend/README.md](backend/README.md) |
| `frontend/` | واجهة **Next.js 15 + TypeScript + Tailwind CSS RTL + TanStack Query + PWA** | [frontend/README.md](frontend/README.md) |
| `docs/` | تصميم قاعدة البيانات التفصيلي ومخطط ERD ومرجع واجهات الـ REST API | [Database Design](docs/Database_Design_v1.0.md) • [API Reference](docs/API_Reference_v1.0.md) |
| `docker-compose.yml` | تشغيل **PostgreSQL 16** والـ Backend عبر Docker | — |

---

## التشغيل المحلي الكامل (Local Development)

لتشغيل الموقع كاملًا على جهازك (الـ Backend والـ Frontend معًا)، افتح نافذتي طرفية (**Terminal 1** و **Terminal 2**):

### الطرفية الأولى: تشغيل الـ Backend (Django API)

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_rafiq --with-demo
.\.venv\Scripts\python.exe manage.py runserver
```

- يعمل الـ API على: `http://127.0.0.1:8000/api/v1/`
- التوثيق التفاعلي (**Swagger UI**): `http://127.0.0.1:8000/api/docs/`
- **ملاحظة قاعدة البيانات**:
  - إذا كان لديك ملف `.env.local` في المجلد الرئيسي (المرتبط بمشروع **Neon PostgreSQL**)، سيتصل Django بقاعدة Neon تلقائيًا.
  - إذا أردت التشغيل على قاعدة **SQLite محلية** فقط بدون إنترنت أو Neon، انقل/عطّل `DATABASE_URL` وسيعمل تلقائيًا بملف `backend/db.sqlite3`.

### الطرفية الثانية: تشغيل الـ Frontend (Next.js PWA)

```powershell
cd frontend
bun install
bun run dev
```

*(يمكنك أيضًا استخدام `npm install` ثم `npm run dev` إذا لم تستخدم `bun`).*

- افتح المتصفح على: `http://localhost:3000`
- تتصل الواجهة افتراضيًا بـ `http://127.0.0.1:8000/api/v1` (ويمكنك تخصيص الرابط عبر إنشاء `frontend/.env.local` من الملف `frontend/.env.local.example`).

---

## حسابات تجريبية جاهزة (بعد تشغيل `seed_rafiq --with-demo`)

كلمة المرور الموحدة للحسابات التجريبية: `RafiqPassword123!`

| البريد الإلكتروني | اسم المستخدم | الدور في المجموعة التجريبية |
| --- | --- | --- |
| `ahmed@rafiq.app` | `ahmed` | مدير مجموعة «رفقاء الفجر والقرآن» |
| `omar@rafiq.app` | `omar` | عضو بالمجموعة |
| `yusuf@rafiq.app` | `yusuf` | عضو بالمجموعة (مخفي من لوحة الترتيب لتجربة الخصوصية) |

---

## التشغيل باستخدام Docker Compose (PostgreSQL محلي)

```powershell
docker compose up --build -d
docker compose exec backend python manage.py seed_rafiq --with-demo
```

---

## تشغيل الاختبارات والتحقق من البناء

### اختبارات الـ Backend التكاملية (تتحقق من الخصوصية ومهلة الـ 12 ساعة ومنع تكرار النقاط):
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test apps.common.tests_integration --verbosity 2
```

### التحقق من بناء الـ Frontend (TypeScript + Production Build):
```powershell
cd frontend
bun run build
```

---

## ملخص النشر السحابي (Neon + Render + Vercel)

1. **قاعدة البيانات (Neon)**: مشروع PostgreSQL سحابي يمنحك رابط `DATABASE_URL`.
2. **الـ Backend (Render Free)**:
   - `Root Directory`: `backend`
   - `Runtime`: `Python 3`
   - `Build Command`: `pip install -r requirements.txt && python manage.py migrate && python manage.py seed_rafiq`
   - `Start Command`: `python manage.py runserver 0.0.0.0:$PORT`
   - `Environment Variables`: `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=False`, `DJANGO_ALLOWED_HOSTS`, `DATABASE_URL`, `CORS_ALLOWED_ORIGINS`.
3. **الـ Frontend (Vercel)**:
   - `Root Directory`: `frontend`
   - `Environment Variable`: `NEXT_PUBLIC_API_URL=https://<your-render-app>.onrender.com/api/v1`
4. أضف رابط Vercel الناتج داخل `CORS_ALLOWED_ORIGINS` في Render.
