import { afterEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  fetchCoreAdhkarContent,
  parseAdhkarContent,
  type AdhkarContentDataset,
} from "./adhkar-content";

const validDataset: AdhkarContentDataset = {
  contentId: "azkar-core",
  version: 2,
  categories: ["morning", "evening", "after_prayer", "sleep"],
  items: Array.from({ length: 75 }, (_, index) => ({
    id: `item-${index}`,
    category: (["morning", "evening", "after_prayer", "sleep"] as const)[
      index % 4
    ],
    title: "ذكر",
    arabicText: "سبحان الله",
    repeatCount: 1,
    reference: index % 2 === 0 ? "المصدر المذكور" : null,
  })),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseAdhkarContent", () => {
  it("accepts the expected dataset and its source/repetition metadata", () => {
    expect(parseAdhkarContent(validDataset)).toEqual(validDataset);
  });

  it("rejects duplicate IDs", () => {
    const invalidDataset = structuredClone(validDataset);
    invalidDataset.items[1].id = invalidDataset.items[0].id;

    expect(() => parseAdhkarContent(invalidDataset)).toThrow(
      "يحتوي ملف الأذكار على ذكر ناقص أو غير صالح."
    );
  });

  it("rejects missing references and invalid repetition counts", () => {
    const missingReference = structuredClone(validDataset);
    missingReference.items[0].reference = " ";
    expect(() => parseAdhkarContent(missingReference)).toThrow(
      "يحتوي ملف الأذكار على ذكر ناقص أو غير صالح."
    );

    const invalidRepeatCount = structuredClone(validDataset);
    invalidRepeatCount.items[0].repeatCount = 0;
    expect(() => parseAdhkarContent(invalidRepeatCount)).toThrow(
      "يحتوي ملف الأذكار على ذكر ناقص أو غير صالح."
    );
  });

  it("rejects an unexpected data version or item count", () => {
    expect(() => parseAdhkarContent({ ...validDataset, version: 3 })).toThrow(
      "ملف الأذكار الثابت غير صالح أو لا يطابق الإصدار المتوقع."
    );
  });

  it("rejects unverified virtue claims", () => {
    const datasetWithVirtue = structuredClone(validDataset);
    Object.assign(datasetWithVirtue.items[0], { fadl: "فضيلة غير موثقة" });
    expect(() => parseAdhkarContent(datasetWithVirtue)).toThrow(
      "يحتوي ملف الأذكار على ذكر ناقص أو غير صالح."
    );
  });

  it("ships the requested morning, evening, sleep, and after-prayer counts without virtue fields", async () => {
    const file = await readFile(
      path.resolve(process.cwd(), "public/content/azkar-core.v2.json"),
      "utf8"
    );
    const dataset = parseAdhkarContent(JSON.parse(file));

    expect(dataset.items.filter((item) => item.category === "morning")).toHaveLength(30);
    expect(dataset.items.filter((item) => item.category === "evening")).toHaveLength(27);
    expect(dataset.items.filter((item) => item.category === "sleep")).toHaveLength(16);
    expect(dataset.items.filter((item) => item.category === "after_prayer")).toHaveLength(2);
    expect(dataset.items.every((item) => !("fadl" in item) && !("virtue" in item))).toBe(true);
    expect(dataset.items.find((item) => item.id === "sleep-11")).toMatchObject({
      repeatCount: 33,
      repeatNote: "لكل صيغة من الصيغ الثلاث",
    });
  });
});

describe("fetchCoreAdhkarContent", () => {
  it("loads the versioned static JSON asset rather than an application API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(validDataset), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchCoreAdhkarContent()).resolves.toEqual(validDataset);
    expect(fetchMock).toHaveBeenCalledWith("/content/azkar-core.v2.json", {
      cache: "force-cache",
    });
  });

  it("surfaces CDN/static-file failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
    );

    await expect(fetchCoreAdhkarContent()).rejects.toThrow(
      "تعذر تحميل حزمة الأذكار الثابتة (HTTP 503)."
    );
  });
});
