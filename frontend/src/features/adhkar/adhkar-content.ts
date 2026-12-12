import { CORE_AZKAR_CONTENT_V2 } from "@/lib/offline/content/content-registry";

export type AdhkarCategory = "morning" | "evening" | "after_prayer" | "sleep";

export interface AdhkarContentItem {
  id: string;
  category: AdhkarCategory;
  title: string;
  arabicText: string;
  repeatCount: number;
  repeatNote?: string;
  reference: string | null;
}

export interface AdhkarContentDataset {
  contentId: string;
  version: number;
  categories: AdhkarCategory[];
  items: AdhkarContentItem[];
}

const ADHKAR_CATEGORIES: readonly AdhkarCategory[] = [
  "morning",
  "evening",
  "after_prayer",
  "sleep",
];

export const ADHKAR_CONTENT_QUERY_KEY = [
  "static-content",
  CORE_AZKAR_CONTENT_V2.contentId,
  CORE_AZKAR_CONTENT_V2.version,
] as const;

const CATEGORY_LABELS: Record<AdhkarCategory, string> = {
  morning: "ذكر الصباح",
  evening: "ذكر المساء",
  after_prayer: "ذكر ما بعد الصلاة",
  sleep: "ذكر النوم",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAdhkarCategory(value: unknown): value is AdhkarCategory {
  return (
    typeof value === "string" &&
    ADHKAR_CATEGORIES.some((category) => category === value)
  );
}

export function parseAdhkarContent(value: unknown): AdhkarContentDataset {
  if (
    !isRecord(value) ||
    value.contentId !== CORE_AZKAR_CONTENT_V2.contentId ||
    value.version !== CORE_AZKAR_CONTENT_V2.version ||
    !Array.isArray(value.categories) ||
    !Array.isArray(value.items) ||
    value.items.length !== CORE_AZKAR_CONTENT_V2.expectedItemCount
  ) {
    throw new Error("ملف الأذكار الثابت غير صالح أو لا يطابق الإصدار المتوقع.");
  }

  const categories: unknown[] = value.categories;
  const rawItems: unknown[] = value.items;
  if (
    !categories.every(isAdhkarCategory) ||
    !ADHKAR_CATEGORIES.every((category) => categories.includes(category))
  ) {
    throw new Error("يحتوي ملف الأذكار على تصنيف غير معروف.");
  }

  const ids = new Set<string>();
  const categoryItemCounts: Record<AdhkarCategory, number> = {
    morning: 0,
    evening: 0,
    after_prayer: 0,
    sleep: 0,
  };
  const items = rawItems.map((item): AdhkarContentItem => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      ids.has(item.id) ||
      !isAdhkarCategory(item.category) ||
      (item.title !== undefined &&
        (typeof item.title !== "string" || !item.title.trim())) ||
      typeof item.arabicText !== "string" ||
      !item.arabicText.trim() ||
      typeof item.repeatCount !== "number" ||
      !Number.isInteger(item.repeatCount) ||
      item.repeatCount < 1 ||
      (item.reference !== null &&
        (typeof item.reference !== "string" || !item.reference.trim())) ||
      (item.repeatNote !== undefined &&
        (typeof item.repeatNote !== "string" || !item.repeatNote.trim())) ||
      "fadl" in item ||
      "virtue" in item
    ) {
      throw new Error("يحتوي ملف الأذكار على ذكر ناقص أو غير صالح.");
    }

    ids.add(item.id);
    categoryItemCounts[item.category] += 1;
    return {
      id: item.id,
      category: item.category,
      title:
        typeof item.title === "string"
          ? item.title
          : `${CATEGORY_LABELS[item.category]} ${categoryItemCounts[item.category]}`,
      arabicText: item.arabicText,
      repeatCount: item.repeatCount,
      repeatNote:
        typeof item.repeatNote === "string" ? item.repeatNote : undefined,
      reference: item.reference,
    };
  });

  return {
    contentId: CORE_AZKAR_CONTENT_V2.contentId,
    version: CORE_AZKAR_CONTENT_V2.version,
    categories,
    items,
  };
}

export async function fetchCoreAdhkarContent(): Promise<AdhkarContentDataset> {
  const response = await fetch(CORE_AZKAR_CONTENT_V2.url, { cache: "force-cache" });
  if (!response.ok) {
    throw new Error(`تعذر تحميل حزمة الأذكار الثابتة (HTTP ${response.status}).`);
  }

  return parseAdhkarContent(await response.json());
}
