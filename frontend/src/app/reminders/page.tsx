"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookMarked, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { rafiqApi } from "@/lib/api";

const TOPICS = [
  { value: "", label: "الكل" },
  { value: "prayer", label: "المحافظة على الصلاة" },
  { value: "time", label: "اغتنام الوقت" },
  { value: "dhikr", label: "الذكر" },
  { value: "companionship", label: "الصحبة الصالحة" },
  { value: "hereafter", label: "الاستعداد للآخرة" },
  { value: "repentance", label: "التوبة والاستغفار" },
];

export default function RemindersPage() {
  const [topic, setTopic] = useState("");
  const [contentType, setContentType] = useState("");

  const remindersQuery = useQuery({
    queryKey: ["reminders"],
    queryFn: () => rafiqApi.listReminders(),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
  const reminders = remindersQuery.data?.filter(
    (item) =>
      (!topic || item.topic === topic) &&
      (!contentType || item.content_type === contentType)
  );

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
            <BookMarked className="w-6 h-6 text-[#0F5E4C]" />
            التذكيرات الإيمانية الموثّقة
          </h1>
          <p className="text-xs text-[#5D6C68] mt-1 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F5E4C]" />
            جميع الآيات والأحاديث موثّقة بمصادرها الصحيحة ودرجتها الشرعية.
          </p>
        </div>

        <div className="rafiq-card p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {TOPICS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setTopic(t.value)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  topic === t.value
                    ? "bg-[#0F5E4C] text-white"
                    : "bg-[#F3EFE6] text-[#495854]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            {[
              ["", "آيات وأحاديث"],
              ["ayah", "آيات قرآنية"],
              ["hadith", "أحاديث نبوية"],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setContentType(val)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                  contentType === val
                    ? "bg-[#F8F0DC] text-[#8A6518] border-[#C89B3C]"
                    : "bg-white text-[#5D6C68] border-[#E8E1D3]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {remindersQuery.isLoading ? (
          <div className="rafiq-card p-6 text-center text-sm text-[#5D6C68]">
            جاري تحميل التذكيرات...
          </div>
        ) : (
          <div className="space-y-3.5">
            {reminders?.map((item) => (
              <article key={item.id} className="rafiq-card p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E7F3EF] text-[#0F5E4C] font-bold">
                    {item.topic_display}
                  </span>
                  <span className="text-[#8A6518] font-bold">{item.content_type_display}</span>
                </div>

                <p className="font-quran text-xl sm:text-2xl leading-loose text-[#1A2623]">
                  {item.content_type === "ayah" ? `﴿${item.arabic_text}﴾` : item.arabic_text}
                </p>

                <div className="text-xs font-bold text-[#0F5E4C]">{item.citation}</div>
                {item.reflection_prompt && (
                  <p className="text-xs text-[#5D6C68] pt-2 border-t border-[#EAE4D8] leading-relaxed">
                    {item.reflection_prompt}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
