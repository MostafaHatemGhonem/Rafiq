"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Globe, KeyRound, Plus, Shield, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiError, rafiqApi } from "@/lib/api";

const COMMON_TIMEZONES = [
  { value: "Africa/Cairo", label: "القاهرة (Africa/Cairo)" },
  { value: "Asia/Riyadh", label: "الرياض / مكة المكرمة (Asia/Riyadh)" },
  { value: "Asia/Dubai", label: "دبي (Asia/Dubai)" },
  { value: "Asia/Kuwait", label: "الكويت (Asia/Kuwait)" },
  { value: "Asia/Amman", label: "عمّان (Asia/Amman)" },
  { value: "Africa/Casablanca", label: "الدار البيضاء (Africa/Casablanca)" },
  { value: "Europe/Istanbul", label: "إسطنبول (Europe/Istanbul)" },
  { value: "Europe/London", label: "لندن (Europe/London)" },
  { value: "America/New_York", label: "نيويورك (America/New_York)" },
];

export default function GroupsPage() {
  const queryClient = useQueryClient();
  const { setActiveGroupId, user } = useAuth();
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [groupTimezone, setGroupTimezone] = useState("Africa/Cairo");
  const [joinCode, setJoinCode] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const groupsQuery = useQuery({
    queryKey: ["groups"],
    queryFn: rafiqApi.listGroups,
    enabled: Boolean(user),
  });

  const createMutation = useMutation({
    mutationFn: rafiqApi.createGroup,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      setActiveGroupId(created.id);
      setGroupName("");
      setGroupDesc("");
      setFeedback({ type: "ok", text: `تم إنشاء مجموعة «${created.name}» بنجاح!` });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر إنشاء المجموعة.",
      });
    },
  });

  const joinMutation = useMutation({
    mutationFn: rafiqApi.joinGroup,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      setActiveGroupId(res.group.id);
      setJoinCode("");
      setFeedback({ type: "ok", text: res.detail });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "رمز الدعوة غير صحيح.",
      });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
            <Users className="w-6 h-6 text-[#0F5E4C]" />
            المجموعات الخاصة
          </h1>
          <p className="text-xs text-[#5D6C68] mt-1">
            مساحة خاصة مع أصدقائك للتعاون على الطاعة مع الحفاظ الكامل على خصوصية كل عضو.
          </p>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-sm font-semibold ${
              feedback.type === "ok"
                ? "bg-[#E7F3EF] text-[#0F5E4C] border border-[#CBE2DA]"
                : "bg-rose-50 text-rose-800 border border-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Active Groups List */}
        <section className="space-y-3">
          <h2 className="text-base font-extrabold text-[#1A2623]">مجموعاتي النشطة</h2>
          {groupsQuery.isLoading ? (
            <div className="rafiq-card p-6 text-center text-sm text-[#5D6C68]">
              جاري تحميل المجموعات...
            </div>
          ) : groupsQuery.data && groupsQuery.data.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {groupsQuery.data.map((group) => (
                <Link
                  key={group.id}
                  href={`/groups/${group.id}`}
                  onClick={() => setActiveGroupId(group.id)}
                  className="rafiq-card p-5 hover:border-[#0F5E4C] transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-extrabold text-[#1A2623]">{group.name}</h3>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                          group.my_role === "admin"
                            ? "bg-[#F8F0DC] text-[#8A6518]"
                            : "bg-[#E7F3EF] text-[#0F5E4C]"
                        }`}
                      >
                        {group.my_role === "admin" ? "مدير المجموعة" : "عضو"}
                      </span>
                    </div>
                    {group.description && (
                      <p className="text-xs text-[#5D6C68] line-clamp-2">{group.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#5D6C68] pt-2 border-t border-[#EAE4D8]">
                    <span className="inline-flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5" />
                      {group.timezone}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[#0F5E4C]">
                      {group.members_count} أعضاء
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rafiq-card p-6 text-center text-sm text-[#5D6C68]">
              لست عضوًا في أي مجموعة بعد. أنشئ مجموعة جديدة مع أصدقائك أو انضم عبر رمز دعوة أدناه.
            </div>
          )}
        </section>

        {/* Create & Join Forms */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Create Private Group */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!groupName.trim()) return;
              createMutation.mutate({
                name: groupName.trim(),
                description: groupDesc.trim(),
                timezone: groupTimezone,
              });
            }}
            className="rafiq-card p-5 space-y-3.5"
          >
            <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#0F5E4C]" />
              إنشاء مجموعة خاصة جديدة
            </h2>

            <div className="space-y-1">
              <label className="text-xs font-bold">اسم المجموعة</label>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="مثال: رفقاء الفجر والقرآن"
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm focus:outline-none focus:border-[#0F5E4C]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold">الوصف (اختياري)</label>
              <textarea
                rows={2}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="هدف المجموعة ورسالتها..."
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm focus:outline-none focus:border-[#0F5E4C]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold">المنطقة الزمنية للمجموعة (تضبط مهلة الـ 12 ساعة)</label>
              <select
                value={groupTimezone}
                onChange={(e) => setGroupTimezone(e.target.value)}
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm focus:outline-none focus:border-[#0F5E4C]"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full rafiq-btn-primary rounded-xl py-2.5 text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {createMutation.isPending ? "جاري الإنشاء..." : "إنشاء المجموعة"}
            </button>
          </form>

          {/* Join Group by Invite Code */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinCode.trim()) return;
              joinMutation.mutate(joinCode.trim());
            }}
            className="rafiq-card p-5 space-y-3.5 flex flex-col justify-between"
          >
            <div className="space-y-3.5">
              <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#C89B3C]" />
                الانضمام إلى مجموعة عبر رمز دعوة
              </h2>
              <p className="text-xs text-[#5D6C68] leading-relaxed">
                المجموعات في رفيق خاصة ولا يمكن دخولها إلا عبر رمز دعوة صالح يرسله لك أحد الأعضاء أو
                مدير المجموعة.
              </p>

              <div className="space-y-1">
                <label className="text-xs font-bold">رمز الدعوة</label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="RFQ-XXXXXX"
                  className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2.5 text-sm font-mono uppercase focus:outline-none focus:border-[#0F5E4C]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#E7F3EF]/60 text-xs text-[#0F5E4C] flex items-start gap-2">
                <Shield className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  انضمامك لأكثر من مجموعة لا يكرر سجلات عباداتك؛ تسجّل صلواتك ووردك مرة واحدة فقط.
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={joinMutation.isPending}
              className="w-full rafiq-btn-primary rounded-xl py-2.5 text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {joinMutation.isPending ? "جاري الانضمام..." : "انضمام للمجموعة"}
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
