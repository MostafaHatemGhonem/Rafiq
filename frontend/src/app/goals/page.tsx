"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Target, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiError, rafiqApi } from "@/lib/api";

export default function PersonalGoalsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [mode, setMode] = useState<"catalog" | "custom">("catalog");
  const [selectedDefId, setSelectedDefId] = useState("");
  const [customName, setCustomName] = useState("");
  const [defaultUnit, setDefaultUnit] = useState("مرة");
  const [targetValue, setTargetValue] = useState(1);
  const [quranFromPage, setQuranFromPage] = useState<number | null>(null);
  const [quranToPage, setQuranToPage] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const personalQuery = useQuery({
    queryKey: ["personal-goals"],
    queryFn: rafiqApi.listPersonalGoals,
    enabled: Boolean(user),
  });

  const definitionsQuery = useQuery({
    queryKey: ["goal-definitions"],
    queryFn: rafiqApi.listGoalDefinitions,
    enabled: Boolean(user),
  });
  const selectedDefinition = definitionsQuery.data?.find(
    (definition) => definition.id === selectedDefId
  );
  const isQuranGoal = mode === "catalog" && selectedDefinition?.tracking_type === "quran";
  const hasQuranPageRange = quranFromPage !== null || quranToPage !== null;
  const isInvalidQuranPageRange =
    hasQuranPageRange &&
    (quranFromPage === null ||
      quranToPage === null ||
      quranFromPage > quranToPage);
  const quranRangePageCount =
    isQuranGoal &&
    quranFromPage !== null &&
    quranToPage !== null &&
    quranFromPage <= quranToPage
      ? quranToPage - quranFromPage + 1
      : null;
  const hasValidQuranPageRange = quranRangePageCount !== null;

  const addMutation = useMutation({
    mutationFn: rafiqApi.createPersonalGoal,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personal-goals"] });
      queryClient.invalidateQueries({ queryKey: ["goals-checklist"] });
      setSelectedDefId("");
      setCustomName("");
      setTargetValue(1);
      setQuranFromPage(null);
      setQuranToPage(null);
      setFeedback({ type: "ok", text: "تمت إضافة هدفك الشخصي الخاص بنجاح." });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر إضافة الهدف الشخصي.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: rafiqApi.deletePersonalGoal,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personal-goals"] });
      queryClient.invalidateQueries({ queryKey: ["goals-checklist"] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
            <Target className="w-6 h-6 text-[#0F5E4C]" />
            أهدافي الشخصية الاختيارية
          </h1>
          <p className="text-xs text-[#5D6C68] mt-1 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#0F5E4C]" />
            جميع أهدافك الشخصية خاصة بك وحدك، ولا تظهر لأي عضو في مجموعاتك.
          </p>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold ${
              feedback.type === "ok"
                ? "bg-[#E7F3EF] text-[#0F5E4C]"
                : "bg-rose-50 text-rose-800"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Current Personal Goals */}
        <section className="rafiq-card p-5 space-y-3">
          <h2 className="text-base font-extrabold text-[#1A2623]">قائمة أهدافي الحالية</h2>
          {personalQuery.data && personalQuery.data.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {personalQuery.data.map((g) => (
                <div
                  key={g.id}
                  className="p-3.5 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-sm text-[#1A2623]">{g.display_title}</div>
                    <div className="text-xs text-[#5D6C68]">
                      المستهدف: {g.target_value} {g.goal_definition.default_unit} (
                      {g.frequency === "daily" ? "يومي" : "أسبوعي"})
                    </div>
                    {g.quran_from_page !== null && g.quran_to_page !== null && (
                      <div className="mt-1 text-xs font-semibold text-[#0F5E4C]">
                        صفحات القرآن: {g.quran_from_page}–{g.quran_to_page}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(g.id)}
                    className="p-2 rounded-lg text-rose-700 hover:bg-rose-50 cursor-pointer"
                    title="حذف الهدف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#5D6C68]">
              لم تضف أهدافًا شخصية بعد (مثل: صلاة الوتر، قيام الليل، صيام التطوع، قراءة في العلم
              الشرعي).
            </p>
          )}
        </section>

        {/* Add Personal Goal Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "catalog") {
              if (!selectedDefId || isInvalidQuranPageRange) return;
              addMutation.mutate({
                goal_definition_id: selectedDefId,
                target_value: quranRangePageCount ?? targetValue,
                quran_from_page: hasValidQuranPageRange
                  ? quranFromPage ?? undefined
                  : undefined,
                quran_to_page: hasValidQuranPageRange
                  ? quranToPage ?? undefined
                  : undefined,
              });
            } else {
              if (!customName.trim()) return;
              addMutation.mutate({
                custom_name: customName.trim(),
                default_unit: defaultUnit.trim() || "مرة",
                target_value: targetValue,
              });
            }
          }}
          className="rafiq-card p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#0F5E4C]" />
              إضافة هدف شخصي جديد
            </h2>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setMode("catalog")}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  mode === "catalog" ? "bg-[#0F5E4C] text-white" : "bg-[#F3EFE6] text-[#495854]"
                }`}
              >
                من الكتالوج
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("custom");
                  setQuranFromPage(null);
                  setQuranToPage(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  mode === "custom" ? "bg-[#0F5E4C] text-white" : "bg-[#F3EFE6] text-[#495854]"
                }`}
              >
                هدف مخصص
              </button>
            </div>
          </div>

          {mode === "catalog" ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                required
                value={selectedDefId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDefId(val);
                  setQuranFromPage(null);
                  setQuranToPage(null);
                  const def = definitionsQuery.data?.find((d) => d.id === val);
                  if (def) setTargetValue(def.default_target_value);
                }}
                className="sm:col-span-2 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2.5 text-sm"
              >
                <option value="">اختر عبادة أو عادة...</option>
                {definitionsQuery.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.default_unit})
                  </option>
                ))}
              </select>
              {isQuranGoal && (
                <div className="sm:col-span-3 space-y-2 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] p-3">
                  <p className="text-xs font-semibold text-[#34423E]">
                    نطاق صفحات القرآن (اختياري)
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs text-[#5D6C68]">
                      <span>من صفحة</span>
                      <input
                        type="number"
                        min={1}
                        max={604}
                        value={quranFromPage ?? ""}
                        onChange={(event) =>
                          setQuranFromPage(
                            event.target.value === "" ? null : Number(event.target.value)
                          )
                        }
                        className="w-full rounded-xl border border-[#E8E1D3] bg-white px-3 py-2.5 text-sm"
                      />
                    </label>
                    <label className="space-y-1 text-xs text-[#5D6C68]">
                      <span>إلى صفحة</span>
                      <input
                        type="number"
                        min={1}
                        max={604}
                        value={quranToPage ?? ""}
                        onChange={(event) =>
                          setQuranToPage(
                            event.target.value === "" ? null : Number(event.target.value)
                          )
                        }
                        className="w-full rounded-xl border border-[#E8E1D3] bg-white px-3 py-2.5 text-sm"
                      />
                    </label>
                  </div>
                  {isInvalidQuranPageRange ? (
                    <p role="alert" className="text-xs text-rose-700">
                      أدخل صفحتي البداية والنهاية، وتأكد أن البداية لا تتجاوز النهاية.
                    </p>
                  ) : hasValidQuranPageRange ? (
                    <p className="text-xs text-[#5D6C68]">
                      مستهدف الورد: {quranRangePageCount} صفحة.
                    </p>
                  ) : (
                    <label className="block space-y-1 text-xs text-[#5D6C68]">
                      <span>أو حدد عدد الصفحات المستهدف</span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={targetValue}
                        onChange={(event) =>
                          setTargetValue(Number(event.target.value) || 1)
                        }
                        className="w-full rounded-xl border border-[#E8E1D3] bg-white px-3 py-2.5 text-sm"
                      />
                    </label>
                  )}
                </div>
              )}
              {!isQuranGoal && (
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={targetValue}
                  onChange={(e) => setTargetValue(Number(e.target.value) || 1)}
                  className="rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2.5 text-sm"
                  placeholder="الكمية المستهدفة"
                />
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="اسم الهدف (مثال: الاستغفار 100 مرة)"
                className="sm:col-span-2 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2.5 text-sm"
              />
              <input
                type="number"
                min={1}
                value={targetValue}
                onChange={(e) => setTargetValue(Number(e.target.value) || 1)}
                className="rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2.5 text-sm"
                placeholder="العدد"
              />
              <input
                type="text"
                value={defaultUnit}
                onChange={(e) => setDefaultUnit(e.target.value)}
                placeholder="الوحدة"
                className="rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2.5 text-sm"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={addMutation.isPending || (isQuranGoal && isInvalidQuranPageRange)}
            className="rafiq-btn-primary px-6 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
          >
            {addMutation.isPending ? "جاري الإضافة..." : "حفظ الهدف الشخصي"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
