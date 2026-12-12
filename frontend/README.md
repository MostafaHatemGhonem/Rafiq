# Rafiq Full-Stack App — Next.js 15 + Drizzle ORM + Neon PostgreSQL + PWA

التطبيق المتكامل لمنصة **رفيق** (الواجهة الأمامية + الـ Backend API + قاعدة البيانات) في مشروع واحد:
- **Frontend**: Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 (`RTL`) + TanStack Query + PWA (`manifest.ts` + `sw.js`).
- **Backend API**: Route Handlers تحت `src/app/api/v1/` مع وحدات مجال معزولة (`src/server/modules/`).
- **Database**: **Neon PostgreSQL** عبر `@neondatabase/serverless` و **Drizzle ORM** (`src/server/db/schema.ts`).
- **Auth**: مصادقة JWT (`jose` + `bcryptjs`) مع تدوير وإبطال الرموز عند الخروج.

---

## التشغيل المحلي

```powershell
cd frontend
bun install
bun run db:push   # تطبيق جداول Drizzle على Neon PostgreSQL
bun run db:seed   # تغذية الأهداف القياسية والشارات والتذكيرات الموثقة
bun run dev       # تشغيل الواجهة والـ API معًا على http://localhost:3000
```

### التحقق من البناء (Production Build)
```powershell
bunx tsc --noEmit
bun run build
bun run start
```

---

## متغيرات البيئة المطلوبة على Vercel
انسخ مرجع [.env.local.example](.env.local.example):
- `DATABASE_URL` (رابط Neon Pooled لتشغيل التطبيق)
- `DATABASE_URL_UNPOOLED` (اختياري للترحيلات عبر `drizzle-kit push`)
- `JWT_SECRET` (مفتاح توقيع JWT سري وقوي)
- `DEFAULT_TIMEZONE` (`Africa/Cairo` كاحتياطي للمستخدم المنفرد؛ المجموعات تحدد منطقتها الزمنية بنفسها)
