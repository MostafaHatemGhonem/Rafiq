import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

const TOPIC_LABELS: Record<string, string> = {
  prayer: "المحافظة على الصلاة",
  time: "اغتنام الوقت",
  dhikr: "الذكر",
  repentance: "التوبة والاستغفار",
  hereafter: "الاستعداد للآخرة",
  companionship: "الصحبة الصالحة والتعاون على البر",
};

const CONTENT_TYPE_LABELS: Record<string, string> = {
  ayah: "آية قرآنية",
  hadith: "حديث نبوي شريف",
};

const SOURCE_TYPE_LABELS: Record<string, string> = {
  quran: "القرآن الكريم",
  hadith_collection: "كتب السنة النبوية المعتمدة",
};

function serializeReminder(
  rem: typeof schema.reminders.$inferSelect,
  src: typeof schema.reminderSources.$inferSelect
) {
  const citation =
    rem.contentType === "ayah"
      ? `سورة ${rem.surahName} — الآية ${rem.ayahNumber}`
      : `${rem.hadithReference} (${rem.hadithGrade})`;

  return {
    id: rem.id,
    code: rem.code,
    content_type: rem.contentType,
    content_type_display: CONTENT_TYPE_LABELS[rem.contentType] || rem.contentType,
    topic: rem.topic,
    topic_display: TOPIC_LABELS[rem.topic] || rem.topic,
    arabic_text: rem.arabicText,
    citation,
    surah_name: rem.surahName,
    ayah_number: rem.ayahNumber,
    hadith_reference: rem.hadithReference,
    hadith_grade: rem.hadithGrade,
    reflection_prompt: rem.reflectionPrompt,
    source: {
      id: src.id,
      code: src.code,
      name: src.name,
      source_type: src.sourceType,
      source_type_display: SOURCE_TYPE_LABELS[src.sourceType] || src.sourceType,
      authenticity_note: src.authenticityNote,
    },
  };
}

export async function listVerifiedReminders(filters?: {
  topic?: string | null;
  contentType?: string | null;
}) {
  const db = getDb();
  const conditions = [
    eq(schema.reminders.isActive, true),
    eq(schema.reminders.isVerified, true),
    eq(schema.reminderSources.isVerified, true),
  ];
  if (filters?.topic) conditions.push(eq(schema.reminders.topic, filters.topic));
  if (filters?.contentType) conditions.push(eq(schema.reminders.contentType, filters.contentType));

  const rows = await db
    .select({ rem: schema.reminders, src: schema.reminderSources })
    .from(schema.reminders)
    .innerJoin(schema.reminderSources, eq(schema.reminders.sourceId, schema.reminderSources.id))
    .where(and(...conditions))
    .orderBy(asc(schema.reminders.displayOrder), asc(schema.reminders.createdAt));

  return rows.map((r) => serializeReminder(r.rem, r.src));
}

export async function getDailyReminder(dateStr: string) {
  const all = await listVerifiedReminders();
  if (all.length === 0) return null;
  const epochDays = Math.floor(Date.parse(`${dateStr}T00:00:00Z`) / 86_400_000);
  const idx = ((epochDays % all.length) + all.length) % all.length;
  return all[idx];
}
