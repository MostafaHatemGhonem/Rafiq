# رفيق (Rafiq) — منصة للصحبة الصالحة والمتابعة اليومية للعبادات

> **«نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار»**

**رفيق** هو تطبيق ويب متكامل وقابل للتثبيت كتطبيق هاتف (**PWA**) مبني بالكامل بـ **Next.js 15 Full-Stack (App Router + TypeScript + Tailwind CSS RTL + Drizzle ORM + Neon PostgreSQL)**، مما يتيح نشره بالكامل على **Vercel + Neon** بدون أي خادم منفصل وبدون تأخير استيقاظ.

---

## هيكل المشروع

| المجلد / الملف | الوصف |
| --- | --- |
| `frontend/` | التطبيق المتكامل (**Next.js 15 Frontend PWA + Backend API Route Handlers `/api/v1/*` + Drizzle ORM**) — راجع [frontend/README.md](frontend/README.md) |
| `docs/` | تصميم قاعدة البيانات التفصيلي ومرجع الواجهات: [Database Design](docs/Database_Design_v1.0.md) • [API Reference](docs/API_Reference_v1.0.md) |
| `backend/` | *(نسخة Django المرجعية السابقة — محفوظة مؤقتًا كمرجع ويمكن حذفها متى شئت)* |

---

## التشغيل المحلي (Local Development) — خطوة واحدة!

بما أن الواجهة والـ Backend أصبحا معًا داخل `frontend/`، تحتاج إلى **طرفية واحدة فقط**:

```powershell
cd frontend
bun install
bun run db:push
bun run db:seed
bun run dev
```

- افتح المتصفح على: `http://localhost:3000`
- نقطة فحص الـ API والاتصال بـ Neon: `http://localhost:3000/api/v1/health`
- **ملاحظة**: يقرأ المشروع `DATABASE_URL` تلقائيًا من `.env.local` (المرتبط بقاعدة **Neon PostgreSQL**).

---

## النشر السحابي الكامل على Vercel (بدون Render!)

1. ارفع المشروع على **GitHub**.
2. في لوحة **Vercel** استورد المستودع واضبط:
   - **Root Directory**: `frontend`
3. أضف متغيرات البيئة في **Vercel → Settings → Environment Variables**:
   - `DATABASE_URL` = رابط الاتصال من Neon (الموجود في `.env.local`)
   - `JWT_SECRET` = نص سري عشوائي طويل (مثل 64 حرفًا)
4. اضغط **Deploy** — يعمل الموقع والـ API وتطبيق الـ PWA معًا على رابط واحد سريع 24/7 بدون أي نوم للخادم!
