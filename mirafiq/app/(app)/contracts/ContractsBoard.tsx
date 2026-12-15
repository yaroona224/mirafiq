"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHead,
  Check,
  EmptyRow,
  Input,
  Notice,
  PageHead,
  Pill,
  Select,
  Table,
  Tabs,
} from "@/components/ui";
import { daysBetween, formatDay, today } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useMyProfile } from "@/lib/useMyProfile";
import {
  FREQUENCIES,
  WEEKDAYS,
  type Contract,
  type ContractService,
  type Frequency,
  type ServiceType,
  type Site,
} from "@/lib/types";

/* ------------------------------------------------------------------ أنواع -- */

type Line = {
  key: string;
  id: string | null;
  service_type_id: string;
  frequency: Frequency;
  weekday: string;
  month_day: string;
};

type Draft = {
  id: string | null;
  site_id: string;
  code: string;
  start_date: string;
  end_date: string;
  off_days: number[];
  visit_day: string;
  notes: string;
  lines: Line[];
};

type PlanRow = { service: string; frequency: string; count: number; first: string; last: string; next: string[] };
type Plan = { rows: PlanRow[]; total: number; fromToday: number };

type Data = {
  contracts: Contract[];
  services: ContractService[];
  catalog: ServiceType[];
  sites: Pick<Site, "id" | "name" | "client_name">[];
  taskCounts: Record<string, { total: number; done: number }>;
  error: string | null;
};

const EMPTY: Draft = {
  id: null,
  site_id: "",
  code: "",
  start_date: "",
  end_date: "",
  off_days: [5],
  visit_day: "",
  notes: "",
  lines: [],
};

let lineSeq = 0;
const newKey = () => `l${++lineSeq}`;

/* ------------------------------------------------------------------ قراءة -- */

async function fetchAll(): Promise<Data> {
  const supabase = createClient();
  const [c, cs, st, s, t] = await Promise.all([
    supabase.from("contracts").select("*").order("end_date"),
    supabase.from("contract_services").select("*"),
    supabase.from("service_types").select("*").eq("is_active", true).order("category").order("name"),
    supabase.from("sites").select("id,name,client_name").eq("is_active", true).order("name"),
    supabase.rpc("contract_task_counts"),
  ]);

  const taskCounts: Data["taskCounts"] = {};
  for (const r of (t.data ?? []) as { contract_id: string; total: number; done: number }[]) {
    taskCounts[r.contract_id] = { total: r.total, done: r.done };
  }

  return {
    contracts: (c.data ?? []) as Contract[],
    services: (cs.data ?? []) as ContractService[],
    catalog: (st.data ?? []) as ServiceType[],
    sites: (s.data ?? []) as Data["sites"],
    taskCounts,
    error: c.error?.message ?? null,
  };
}

/* ------------------------------------------------------------ حالة العقد -- */

function lifeOf(c: Contract): { label: string; tone: "new" | "run" | "done" | "crit" | "neutral" } {
  const left = daysBetween(today(), c.end_date);
  if (c.status === "مسودة") return { label: "مسودة", tone: "neutral" };
  if (left < 0) return { label: "منتهي", tone: "done" };
  if (left <= 30) return { label: `تجديد خلال ${left} يوم`, tone: "crit" };
  if (daysBetween(today(), c.start_date) > 0) return { label: "لم يبدأ", tone: "new" };
  return { label: "ساري", tone: "run" };
}

/* ================================================================= الشاشة == */

export function ContractsBoard() {
  const { role } = useMyProfile();
  const canEdit = !role || role === "admin" || role === "sales";

  const [data, setData] = useState<Data | null>(
    isSupabaseConfigured
      ? null
      : { contracts: [], services: [], catalog: [], sites: [], taskCounts: {}, error: null },
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [filter, setFilter] = useState("all");
  const [msg, setMsg] = useState<{ tone: "info" | "crit"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => setData(await fetchAll()), []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;
    void (async () => {
      const d = await fetchAll();
      if (alive) setData(d);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const contracts = useMemo(() => data?.contracts ?? [], [data]);
  const catalog = useMemo(() => data?.catalog ?? [], [data]);
  const siteName = useMemo(() => new Map((data?.sites ?? []).map((s) => [s.id, s])), [data]);
  const svcName = useMemo(() => new Map(catalog.map((s) => [s.id, s])), [catalog]);

  /* ------------------------------------------------------------ المحرر -- */

  function open(c: Contract | null) {
    setPlan(null);
    setMsg(null);
    if (!c) {
      setDraft({ ...EMPTY, lines: [] });
    } else {
      const lines = (data?.services ?? [])
        .filter((s) => s.contract_id === c.id)
        .map<Line>((s) => ({
          key: newKey(),
          id: s.id,
          service_type_id: s.service_type_id,
          frequency: s.frequency,
          weekday: s.weekday == null ? "" : String(s.weekday),
          month_day: s.month_day == null ? "" : String(s.month_day),
        }));
      setDraft({
        id: c.id,
        site_id: c.site_id,
        code: c.code ?? "",
        start_date: c.start_date,
        end_date: c.end_date,
        off_days: c.off_days ?? [5],
        visit_day: c.visit_day == null ? "" : String(c.visit_day),
        notes: c.notes ?? "",
        lines,
      });
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function patch(p: Partial<Draft>) {
    if (!draft) return;
    setDraft({ ...draft, ...p });
    setPlan(null);
  }

  function addLine(serviceId: string) {
    if (!draft || !serviceId) return;
    if (draft.lines.some((l) => l.service_type_id === serviceId)) return;
    const svc = svcName.get(serviceId);
    patch({
      lines: [
        ...draft.lines,
        {
          key: newKey(),
          id: null,
          service_type_id: serviceId,
          frequency: svc?.default_frequency ?? "شهري",
          weekday: "",
          month_day: "",
        },
      ],
    });
  }

  function setLine(key: string, p: Partial<Line>) {
    if (!draft) return;
    patch({ lines: draft.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) });
  }

  function dropLine(key: string) {
    if (!draft) return;
    patch({ lines: draft.lines.filter((l) => l.key !== key) });
  }

  function validate(d: Draft): string | null {
    if (!d.site_id) return "اختر المشروع.";
    if (!d.start_date || !d.end_date) return "حدد تاريخ البداية والنهاية.";
    if (d.end_date < d.start_date) return "تاريخ النهاية قبل البداية.";
    if (d.lines.length === 0) return "أضف خدمة واحدة على الأقل.";
    if (d.off_days.length >= 7) return "لازم يكون فيه يوم عمل واحد على الأقل.";
    return null;
  }

  /** يحفظ العقد وخدماته، ويرجع رقم العقد. */
  async function persist(d: Draft): Promise<string | null> {
    const supabase = createClient();
    const values = {
      site_id: d.site_id,
      code: d.code.trim() || null,
      start_date: d.start_date,
      end_date: d.end_date,
      off_days: d.off_days,
      visit_day: d.visit_day ? Number(d.visit_day) : null,
      notes: d.notes.trim() || null,
    };
    const res = d.id
      ? await supabase.from("contracts").update(values).eq("id", d.id).select("id").single()
      : await supabase.from("contracts").insert(values).select("id").single();
    if (res.error || !res.data) {
      setMsg({ tone: "crit", text: res.error?.message ?? "تعذّر حفظ العقد" });
      return null;
    }
    const id = res.data.id as string;

    // الخدمات: تحديث الموجود، إضافة الجديد، وشيل اللي انشال من العقد.
    const before = (data?.services ?? []).filter((s) => s.contract_id === id);
    const keepIds = new Set(d.lines.map((l) => l.id).filter(Boolean) as string[]);
    const removed = before.filter((s) => !keepIds.has(s.id)).map((s) => s.id);
    if (removed.length) {
      const { error } = await supabase.from("contract_services").delete().in("id", removed);
      if (error) return fail(error.message);
    }
    // بدون id: التعارض يُحل على (العقد، الخدمة) فيتحدّث الموجود ويُضاف الجديد.
    const rows = d.lines.map((l) => ({
      contract_id: id,
      service_type_id: l.service_type_id,
      frequency: l.frequency,
      weekday: l.frequency === "أسبوعي" && l.weekday !== "" ? Number(l.weekday) : null,
      month_day:
        l.frequency !== "يومي" && l.frequency !== "أسبوعي" && l.month_day !== ""
          ? Number(l.month_day)
          : null,
    }));
    const { error } = await supabase
      .from("contract_services")
      .upsert(rows, { onConflict: "contract_id,service_type_id" });
    if (error) return fail(error.message);

    return id;

    function fail(text: string) {
      setMsg({ tone: "crit", text });
      return null;
    }
  }

  async function saveDraft() {
    if (!draft) return;
    const err = validate(draft);
    if (err) return setMsg({ tone: "crit", text: err });
    setBusy("save");
    const id = await persist(draft);
    setBusy(null);
    if (!id) return;
    await load();
    setDraft({ ...draft, id });
    setMsg({ tone: "info", text: "انحفظ العقد. راجع الخطة ثم اعتمدها لتوليد المهام." });
  }

  async function preview() {
    if (!draft) return;
    const err = validate(draft);
    if (err) return setMsg({ tone: "crit", text: err });
    setBusy("plan");
    const id = await persist(draft);
    if (!id) return setBusy(null);
    const { data: sched, error } = await createClient().rpc("contract_schedule", {
      p_contract: id,
    });
    setBusy(null);
    if (error) return setMsg({ tone: "crit", text: error.message });

    await load();
    const fresh = await createClient().from("contract_services").select("*").eq("contract_id", id);
    const byLine = new Map(((fresh.data ?? []) as ContractService[]).map((s) => [s.id, s]));

    const now = today();
    const groups = new Map<string, string[]>();
    for (const r of (sched ?? []) as { contract_service_id: string; due_date: string }[]) {
      (groups.get(r.contract_service_id) ?? groups.set(r.contract_service_id, []).get(r.contract_service_id)!).push(
        r.due_date,
      );
    }
    const rows: PlanRow[] = [...groups.entries()].map(([lineId, days]) => {
      days.sort();
      const line = byLine.get(lineId);
      return {
        service: svcName.get(line?.service_type_id ?? "")?.name ?? "—",
        frequency: line?.frequency ?? "—",
        count: days.length,
        first: days[0],
        last: days[days.length - 1],
        next: days.filter((d) => d >= now).slice(0, 3),
      };
    });
    rows.sort((a, b) => b.count - a.count);
    const all = [...groups.values()].flat();
    setDraft({ ...draft, id });
    setPlan({ rows, total: all.length, fromToday: all.filter((d) => d >= now).length });
    setMsg(null);
  }

  async function approve() {
    if (!draft?.id) return;
    setBusy("gen");
    const supabase = createClient();
    const { data: n, error } = await supabase.rpc("generate_contract_tasks", {
      p_contract: draft.id,
    });
    if (error) {
      setBusy(null);
      return setMsg({ tone: "crit", text: error.message });
    }
    const { count: open } = await supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("contract_id", draft.id)
      .is("employee_id", null)
      .eq("status", "جديد");
    setBusy(null);
    await load();
    setDraft(null);
    setPlan(null);
    setMsg({
      tone: "info",
      text:
        `تم اعتماد الخطة وإضافة ${n ?? 0} مهمة للكاليندر.` +
        (open ? ` ${open} مهمة بلا فني مناسب، تظهر للمشرف في الكاليندر.` : " كل المهام توكّلت لفنيين."),
    });
  }

  /* -------------------------------------------------------------- عرض -- */

  const tabs = useMemo(() => {
    const lives = contracts.map(lifeOf);
    const n = (f: (l: ReturnType<typeof lifeOf>) => boolean) => lives.filter(f).length;
    return [
      { value: "all", label: "الكل", count: contracts.length },
      { value: "renew", label: "تجديد قريب", count: n((l) => l.tone === "crit"), tone: "crit" as const },
      { value: "run", label: "ساري", count: n((l) => l.tone === "run" || l.tone === "new") },
      { value: "draft", label: "مسودة", count: n((l) => l.label === "مسودة") },
      { value: "done", label: "منتهي", count: n((l) => l.tone === "done") },
    ];
  }, [contracts]);

  const shown = contracts.filter((c) => {
    const l = lifeOf(c);
    if (filter === "renew") return l.tone === "crit";
    if (filter === "run") return l.tone === "run" || l.tone === "new";
    if (filter === "draft") return l.label === "مسودة";
    if (filter === "done") return l.tone === "done";
    return true;
  });

  const unused = catalog.filter((s) => !draft?.lines.some((l) => l.service_type_id === s.id));

  return (
    <>
      <PageHead
        title="العقود"
        sub="العقد يدخل مرة وحدة: النظام يطلع خطة العمل، ويوزّع المهام على الكاليندر والفنيين طول مدة العقد."
      />

      <div className="u-stack">
        {msg ? (
          <Notice tone={msg.tone} title={msg.tone === "crit" ? "انتبه" : undefined}>
            {msg.text}
          </Notice>
        ) : null}
        {data?.error ? (
          <Notice tone="crit" title="تعذّرت قراءة العقود">
            {data.error} — تأكد إن ملف ترحيل المرحلة الثانية انشغّل.
          </Notice>
        ) : null}

        {draft ? (
          <Card>
            <CardHead
              title={draft.id ? "تعديل عقد" : "عقد جديد"}
              extra={
                <Button variant="ghost" onClick={() => setDraft(null)}>
                  إغلاق
                </Button>
              }
            />
            <CardBody>
              <div className="u-stack">
                <div className="form-grid">
                  <Select
                    label="المشروع"
                    name="site_id"
                    value={draft.site_id}
                    onChange={(e) => patch({ site_id: e.target.value })}
                    options={[
                      { value: "", label: "اختر المشروع" },
                      ...(data?.sites ?? []).map((s) => ({
                        value: s.id,
                        label: s.client_name ? `${s.name} — ${s.client_name}` : s.name,
                      })),
                    ]}
                  />
                  <Input
                    label="رقم العقد"
                    name="code"
                    placeholder="اختياري"
                    value={draft.code}
                    onChange={(e) => patch({ code: e.target.value })}
                  />
                  <Input
                    label="تاريخ البداية"
                    name="start_date"
                    type="date"
                    value={draft.start_date}
                    onChange={(e) => patch({ start_date: e.target.value })}
                  />
                  <Input
                    label="تاريخ النهاية"
                    name="end_date"
                    type="date"
                    value={draft.end_date}
                    onChange={(e) => patch({ end_date: e.target.value })}
                  />
                  <Input
                    label="يوم الزيارة الشهري"
                    name="visit_day"
                    type="number"
                    min={1}
                    max={28}
                    placeholder="مثلاً 10"
                    hint="يجمع الخدمات الشهرية والربعية في يوم واحد"
                    value={draft.visit_day}
                    onChange={(e) => patch({ visit_day: e.target.value })}
                  />
                </div>

                <div className="field">
                  <span className="field-label">أيام الإجازة الأسبوعية</span>
                  <div className="u-row" style={{ flexWrap: "wrap" }}>
                    {WEEKDAYS.map((name, i) => (
                      <label key={name} className="u-row">
                        <Check
                          label={name}
                          checked={draft.off_days.includes(i)}
                          onChange={(on) =>
                            patch({
                              off_days: on
                                ? [...draft.off_days, i].sort()
                                : draft.off_days.filter((d) => d !== i),
                            })
                          }
                        />
                        <span>{name}</span>
                      </label>
                    ))}
                  </div>
                  <span className="field-hint">أي موعد يطيح على إجازة ينتقل لأقرب يوم عمل.</span>
                </div>

                <div className="field">
                  <span className="field-label">الخدمات المشمولة ({draft.lines.length})</span>
                  <Table>
                    <thead>
                      <tr>
                        <th>الخدمة</th>
                        <th>التكرار</th>
                        <th>اليوم</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {draft.lines.length === 0 ? (
                        <EmptyRow colSpan={4} text="ما فيه خدمات بعد. أضفها من القائمة تحت." />
                      ) : (
                        draft.lines.map((l) => {
                          const svc = svcName.get(l.service_type_id);
                          return (
                            <tr key={l.key}>
                              <td className="table-strong">
                                {svc?.name ?? "—"}{" "}
                                {svc ? <Pill tone="neutral">{svc.category}</Pill> : null}
                              </td>
                              <td>
                                <Select
                                  aria-label="التكرار"
                                  name={`freq-${l.key}`}
                                  value={l.frequency}
                                  onChange={(e) => setLine(l.key, { frequency: e.target.value as Frequency })}
                                  options={FREQUENCIES}
                                />
                              </td>
                              <td>
                                {l.frequency === "أسبوعي" ? (
                                  <Select
                                    aria-label="يوم الأسبوع"
                                    name={`wd-${l.key}`}
                                    value={l.weekday}
                                    onChange={(e) => setLine(l.key, { weekday: e.target.value })}
                                    options={[
                                      { value: "", label: "يوم بداية العقد" },
                                      ...WEEKDAYS.map((w, i) => ({ value: String(i), label: w })),
                                    ]}
                                  />
                                ) : l.frequency === "يومي" ? (
                                  <span className="table-dim">كل يوم عمل</span>
                                ) : (
                                  <Input
                                    aria-label="يوم الشهر"
                                    name={`md-${l.key}`}
                                    type="number"
                                    min={1}
                                    max={31}
                                    placeholder={draft.visit_day ? `يوم ${draft.visit_day}` : "يوم البداية"}
                                    value={l.month_day}
                                    onChange={(e) => setLine(l.key, { month_day: e.target.value })}
                                  />
                                )}
                              </td>
                              <td>
                                <Button variant="ghost" onClick={() => dropLine(l.key)}>
                                  شيل
                                </Button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </Table>
                  <Select
                    label="إضافة خدمة"
                    name="add_service"
                    value=""
                    onChange={(e) => addLine(e.target.value)}
                    options={[
                      { value: "", label: "اختر خدمة من القائمة" },
                      ...unused.map((s) => ({
                        value: s.id,
                        label: `${s.name} (${s.category} · ${s.default_frequency})`,
                      })),
                    ]}
                  />
                </div>

                <Input
                  label="ملاحظات"
                  name="notes"
                  value={draft.notes}
                  onChange={(e) => patch({ notes: e.target.value })}
                />

                {canEdit ? (
                  <div className="u-row" style={{ flexWrap: "wrap" }}>
                    <Button variant="secondary" onClick={saveDraft} disabled={busy !== null}>
                      {busy === "save" ? "جارٍ الحفظ..." : "حفظ كمسودة"}
                    </Button>
                    <Button onClick={preview} disabled={busy !== null}>
                      {busy === "plan" ? "جارٍ الحساب..." : "معاينة خطة العمل"}
                    </Button>
                  </div>
                ) : (
                  <Notice tone="warn">إضافة العقود وتعديلها للمبيعات ومدير النظام.</Notice>
                )}

                {plan ? (
                  <Card>
                    <CardHead
                      title={`خطة العمل: ${plan.total} مهمة طول مدة العقد`}
                      extra={<span className="table-dim">{plan.fromToday} منها من اليوم وطالع</span>}
                    />
                    <Table>
                      <thead>
                        <tr>
                          <th>الخدمة</th>
                          <th>التكرار</th>
                          <th>عدد المرات</th>
                          <th>أول موعد</th>
                          <th>آخر موعد</th>
                          <th>المواعيد القادمة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plan.rows.map((r) => (
                          <tr key={r.service}>
                            <td className="table-strong">{r.service}</td>
                            <td className="table-dim">{r.frequency}</td>
                            <td className="u-num">{r.count}</td>
                            <td className="table-dim">{formatDay(r.first)}</td>
                            <td className="table-dim">{formatDay(r.last)}</td>
                            <td className="table-dim">{r.next.map(formatDay).join("، ") || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                    <CardBody>
                      <div className="u-row" style={{ flexWrap: "wrap" }}>
                        <Button onClick={approve} disabled={busy !== null}>
                          {busy === "gen" ? "جارٍ التوليد..." : `اعتماد وإضافة ${plan.fromToday} مهمة للكاليندر`}
                        </Button>
                        <span className="field-hint">
                          المهام تبدأ من اليوم. إعادة الاعتماد بعد أي تعديل آمنة: المهام المنجزة ما تنلمس.
                        </span>
                      </div>
                    </CardBody>
                  </Card>
                ) : null}
              </div>
            </CardBody>
          </Card>
        ) : canEdit ? (
          <div>
            <Button onClick={() => open(null)}>عقد جديد</Button>
          </div>
        ) : null}

        <Tabs label="حالة العقد" items={tabs} value={filter} onChange={setFilter} />

        <Card>
          <Table>
            <thead>
              <tr>
                <th>المشروع</th>
                <th>رقم العقد</th>
                <th>المدة</th>
                <th>الخدمات</th>
                <th>المهام المنجزة</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data === null ? (
                <EmptyRow colSpan={7} text="جارٍ التحميل..." />
              ) : shown.length === 0 ? (
                <EmptyRow colSpan={7} text="لا توجد عقود." />
              ) : (
                shown.map((c) => {
                  const life = lifeOf(c);
                  const tc = data.taskCounts[c.id];
                  const site = siteName.get(c.site_id);
                  return (
                    <tr key={c.id}>
                      <td className="table-strong">
                        {site?.name ?? "—"}
                        {site?.client_name ? <div className="table-dim">{site.client_name}</div> : null}
                      </td>
                      <td className="u-mono">{c.code ?? "—"}</td>
                      <td className="table-dim">
                        {formatDay(c.start_date)} ← {formatDay(c.end_date)}
                      </td>
                      <td className="u-num">
                        {data.services.filter((s) => s.contract_id === c.id).length}
                      </td>
                      <td className="u-num">{tc ? `${tc.done} / ${tc.total}` : "—"}</td>
                      <td>
                        <Pill tone={life.tone}>{life.label}</Pill>
                      </td>
                      <td>
                        <Button variant="ghost" onClick={() => open(c)}>
                          {canEdit ? "فتح" : "عرض"}
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
