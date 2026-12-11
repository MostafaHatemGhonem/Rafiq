# رفيق (Rafiq) — REST API Reference v1.0

جميع الواجهات تعمل تحت المسار الأساسي `/api/v1/` وتدعم التوثيق التفاعلي عبر:
- **Swagger UI**: `http://localhost:8000/api/docs/`
- **ReDoc**: `http://localhost:8000/api/redoc/`
- **OpenAPI 3 Schema**: `http://localhost:8000/api/schema/`

المصادقة تتم عبر ترويسة JWT:
```http
Authorization: Bearer <access_token>
```

---

## 1. الحسابات والمصادقة (`accounts`)

| الطريقة | المسار | الوصف | الصلاحية |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register/` | إنشاء حساب جديد + ملف شخصي وإرجاع رموز JWT | عام |
| `POST` | `/api/v1/auth/login/` | تسجيل الدخول بالبريد الإلكتروني أو اسم المستخدم (`identifier` + `password`) | عام |
| `POST` | `/api/v1/auth/token/refresh/` | تجديد رمز الوصول (`access`) مع تدوير الرموز | عام |
| `POST` | `/api/v1/auth/logout/` | تسجيل الخروج وإبطال `refresh` في القائمة السوداء | مستخدم مسجل |
| `GET / PATCH` | `/api/v1/accounts/me/` | عرض وتعديل بيانات الحساب والخصوصية (`show_on_leaderboard`, `daily_quran_target_pages`, ...) | مستخدم مسجل |
| `POST` | `/api/v1/accounts/change-password/` | تغيير كلمة المرور | مستخدم مسجل |

---

## 2. المجموعات الخاصة (`groups`)

| الطريقة | المسار | الوصف | الصلاحية |
| --- | --- | --- | --- |
| `GET / POST` | `/api/v1/groups/` | استعراض مجموعات المستخدم أو إنشاء مجموعة خاصة جديدة (مع تحديد `timezone`) | مستخدم مسجل |
| `POST` | `/api/v1/groups/join/` | الانضمام لمجموعة عبر `code` (رمز الدعوة السريع أو رمز دعوة مخصص) | مستخدم مسجل |
| `GET / PATCH / DELETE` | `/api/v1/groups/{group_id}/` | تفاصيل المجموعة (للأعضاء)؛ تعديل الإعدادات والمنطقة الزمنية أو الإغلاق (للمدير فقط) | عضو / مدير |
| `POST` | `/api/v1/groups/{group_id}/leave/` | مغادرة المجموعة | عضو المجموعة |
| `PATCH` | `/api/v1/groups/{group_id}/privacy/` | إظهار/إخفاء مشاركة العضو في لوحة ترتيب هذه المجموعة تحديدًا | عضو المجموعة |
| `POST` | `/api/v1/groups/{group_id}/rotate-invite-code/` | تجديد رمز الدعوة السريع للمجموعة | مدير المجموعة |
| `GET` | `/api/v1/groups/{group_id}/members/` | قائمة أعضاء المجموعة النشطين (بيانات عامة آمنة فقط) | عضو المجموعة |
| `PATCH / DELETE` | `/api/v1/groups/{group_id}/members/{membership_id}/` | ترقية/خفض دور عضو أو إزالته (مع منع إزالة المدير الوحيد) | مدير المجموعة |
| `GET / POST` | `/api/v1/groups/{group_id}/invitations/` | عرض أو إنشاء رموز دعوة بصلاحية وعدد استخدامات محدد | مدير المجموعة |
| `POST` | `/api/v1/groups/{group_id}/invitations/{invitation_id}/revoke/` | إلغاء دعوة نشطة | مدير المجموعة |
| `GET` | `/api/v1/groups/{group_id}/dashboard/?date=YYYY-MM-DD` | **لوحة الإحصائيات الجماعية المحمية بالخصوصية** (نسب إنجاز جماعية دون كشف تقصير أي فرد) | عضو المجموعة |

---

## 3. الأهداف المشتركة والشخصية (`goals`)

| الطريقة | المسار | الوصف | الصلاحية |
| --- | --- | --- | --- |
| `GET` | `/api/v1/goals/definitions/` | كتالوج تعريفات الأهداف القياسية والمخصصة | مستخدم مسجل |
| `GET / POST` | `/api/v1/groups/{group_id}/goals/` | عرض الأهداف المشتركة للمجموعة (للأعضاء) أو إضافة هدف مشترك (للمدير فقط) | عضو / مدير |
| `PATCH / DELETE` | `/api/v1/groups/{group_id}/goals/{goal_id}/` | تعديل أو إيقاف هدف مشترك | مدير المجموعة |
| `GET / POST` | `/api/v1/goals/personal/` | عرض أو إضافة هدف شخصي خاص (لا يظهر لأي عضو آخر) | المالك فقط |
| `PATCH / DELETE` | `/api/v1/goals/personal/{goal_id}/` | تعديل أو حذف هدف شخصي | المالك فقط |
| `GET` | `/api/v1/goals/checklist/?date=YYYY-MM-DD&group_id=...` | قائمة المتابعة اليومية الموحدة (المشتركة + الشخصية) مع حالة الإنجاز لحظيًا | مستخدم مسجل |

---

## 4. متابعة العبادات (`tracking`)

جميع عمليات الكتابة تتحقق تلقائيًا من **مهلة الـ 12 ساعة بعد نهاية اليوم** وفق المنطقة الزمنية للمجموعة:

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| `GET` | `/api/v1/tracking/day/?date=YYYY-MM-DD&group_id=...` | ورقة المتابعة اليومية الكاملة (الصلوات الخمس، القرآن، الأذكار، العادات) + حالة نافذة التسجيل |
| `POST` | `/api/v1/tracking/prayers/` | تسجيل/تحديث صلاة (`on_time`, `late`, `missed`, `not_recorded`) وتفاصيل الجماعة الاختيارية |
| `POST` | `/api/v1/tracking/prayers/batch/` | تسجيل/تحديث عدة صلوات في خطوة واحدة |
| `POST` | `/api/v1/tracking/quran/` | تسجيل/تحديث الورد القرآني أو الحفظ أو المراجعة |
| `POST` | `/api/v1/tracking/adhkar/` | تسجيل/تحديث أذكار الصباح/المساء/بعد الصلاة/النوم/ذكر مطلق |
| `POST` | `/api/v1/tracking/habits/` | تسجيل/تحديث الأهداف والعادات الإضافية (الوتر، قيام الليل، الصدقة، صلة الرحم...) |
| `GET` | `/api/v1/tracking/me/stats/?days=7` | إحصائيات المستخدم الشخصية التفصيلية (خاصة بالمستخدم وحده) |

---

## 5. المراجعة اليومية (`daily_review`)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| `GET` | `/api/v1/daily-review/?date=YYYY-MM-DD&group_id=...` | ملخص نهاية اليوم الخاص بالمستخدم (مكتمل / غير مسجل / مصرح بعدم أدائه + العد التنازلي لمهلة الـ 12 ساعة) |
| `POST` | `/api/v1/daily-review/complete/` | تأكيد إتمام المراجعة اليومية مع خاطرة محاسبة خاصة بالمستخدم |
| `GET` | `/api/v1/daily-review/history/` | الأرشيف الخاص بالمراجعات اليومية السابقة |

---

## 6. النقاط والترتيب والتذكيرات والإشعارات (`points`, `reminders`, `notifications`)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| `GET` | `/api/v1/points/me/` | رصيد XP والشارات المكتسبة وسجل حركات النقاط الخاص بالمستخدم |
| `GET` | `/api/v1/points/rules/` | قواعد احتساب النقاط المعلنة والمبدأ الأخلاقي للمنصة |
| `GET` | `/api/v1/groups/{group_id}/leaderboard/?period=daily\|weekly\|monthly` | لوحة الترتيب الاختيارية للأعضاء الموافقين على إظهار مشاركتهم فقط |
| `GET` | `/api/v1/reminders/daily/` | التذكير الإيماني الموثق لليوم |
| `GET` | `/api/v1/reminders/?topic=...&content_type=ayah\|hadith` | تصفح التذكيرات الإيمانية الموثقة حسب الموضوع والنوع |
| `GET` | `/api/v1/notifications/?unread_only=true` | قائمة إشعارات المستخدم وعدد غير المقروء |
| `POST` | `/api/v1/notifications/{id}/read/` و `/read-all/` | تعليم الإشعارات كمقروءة |
| `GET / PATCH` | `/api/v1/notifications/preferences/` | تخصيص تفضيلات الإشعارات أو إيقافها |
