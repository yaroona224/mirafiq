"use client";

import { useCallback, useEffect, useState } from "react";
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
  Switch,
  Table,
} from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useMyProfile } from "@/lib/useMyProfile";
import type { Employee, Profile, ProjectMember, Site } from "@/lib/types";

type Draft = {
  id: string | null;
  name: string;
  client_name: string;
  owner_phone: string;
  owner_email: string;
  location: string;
  supervisor_id: string;
  team: Set<string>;
};

const EMPTY: Draft = {
  id: null,
  name: "",
  client_name: "",
  owner_phone: "",
  owner_email: "",
  location: "",
  supervisor_id: "",
  team: new Set(),
};

type Data = {
  sites: Site[];
  members: ProjectMember[];
  employees: Employee[];
  supervisors: Pick<Profile, "id" | "full_name">[];
  error: string | null;
};

async function fetchAll(): Promise<Data> {
  const supabase = createClient();
  const [s, m, e, p] = await Promise.all([
    supabase.from("sites").select("*").order("is_active", { ascending: false }).order("name"),
    supabase.from("project_members").select("*"),
    supabase.from("employees").select("*").eq("is_active", true).order("full_name"),
    supabase
      .from("profiles")
      .select("id,full_name")
      .in("role", ["supervisor", "maintenance_manager", "admin"])
      .order("full_name"),
  ]);
  return {
    sites: (s.data ?? []) as Site[],
    // قبل ترحيل المرحلة الأولى ما فيه جدول فريق — نكمل بدونه.
    members: (m.data ?? []) as ProjectMember[],
    employees: (e.data ?? []) as Employee[],
    supervisors: (p.data ?? []) as Pick<Profile, "id" | "full_name">[],
    error: s.error?.message ?? null,
  };
}

export function ProjectsBoard() {
  const { role } = useMyProfile();
  const canEdit = !role || ["admin", "sales", "supervisor", "maintenance_manager"].includes(role);

  const [data, setData] = useState<Data | null>(
    isSupabaseConfigured
      ? null
      : { sites: [], members: [], employees: [], supervisors: [], error: null },
  );
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [term, setTerm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  const sites = data?.sites ?? [];
  const members = data?.members ?? [];
  const employees = data?.employees ?? [];
  const supervisors = data?.supervisors ?? [];
  const empName = new Map(employees.map((e) => [e.id, e]));
  const supName = new Map(supervisors.map((p) => [p.id, p.full_name ?? "—"]));

  function edit(s: Site) {
    setDraft({
      id: s.id,
      name: s.name,
      client_name: s.client_name ?? "",
      owner_phone: s.owner_phone ?? "",
      owner_email: s.owner_email ?? "",
      location: s.location ?? "",
      supervisor_id: s.supervisor_id ?? "",
      team: new Set(members.filter((m) => m.site_id === s.id).map((m) => m.employee_id)),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleTeam(id: string, on: boolean) {
    const team = new Set(draft.team);
    if (on) team.add(id);
    else team.delete(id);
    setDraft({ ...draft, team });
  }

  async function save() {
    if (!draft.name.trim()) {
      setError("اكتب اسم المشروع.");
      return;
    }
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const values = {
      name: draft.name.trim(),
      client_name: draft.client_name.trim() || null,
      owner_phone: draft.owner_phone.trim() || null,
      owner_email: draft.owner_email.trim() || null,
      location: draft.location.trim() || null,
      supervisor_id: draft.supervisor_id || null,
    };

    const res = draft.id
      ? await supabase.from("sites").update(values).eq("id", draft.id).select("id").single()
      : await supabase.from("sites").insert(values).select("id").single();

    if (res.error || !res.data) {
      setSaving(false);
      setError(res.error?.message ?? "تعذّر الحفظ");
      return;
    }

    // مزامنة الفريق: نضيف الجديد ونشيل اللي انشال من الاختيار فقط.
    const siteId = res.data.id as string;
    const before = new Set(members.filter((m) => m.site_id === siteId).map((m) => m.employee_id));
    const add = [...draft.team].filter((id) => !before.has(id));
    const remove = [...before].filter((id) => !draft.team.has(id));

    if (add.length) {
      const { error } = await supabase
        .from("project_members")
        .insert(add.map((employee_id) => ({ site_id: siteId, employee_id })));
      if (error) setError(error.message);
    }
    if (remove.length) {
      const { error } = await supabase
        .from("project_members")
        .delete()
        .eq("site_id", siteId)
        .in("employee_id", remove);
      if (error) setError(error.message);
    }

    setSaving(false);
    setDraft(EMPTY);
    await load();
  }

  async function setActive(s: Site, on: boolean) {
    const { error } = await createClient().from("sites").update({ is_active: on }).eq("id", s.id);
    if (error) setError(error.message);
    await load();
  }

  const q = term.trim();
  const shown = sites.filter(
    (s) => !q || s.name.includes(q) || (s.client_name ?? "").includes(q),
  );

  return (
    <>
      <PageHead
        title="المشاريع"
        sub="كل مشروع: المالك وطريقة التواصل معه، والمشرف، والفريق اللي تتوكّل له المهام."
      />

      <div className="u-stack">
        {error || data?.error ? (
          <Notice tone="crit" title="فيه مشكلة">
            {error ?? data?.error}
          </Notice>
        ) : null}

        {canEdit ? (
          <Card>
            <CardHead title={draft.id ? "تعديل مشروع" : "مشروع جديد"} />
            <CardBody>
              <div className="u-stack">
                <div className="form-grid">
                  <Input
                    label="اسم المشروع"
                    name="name"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                  <Input
                    label="المالك"
                    name="client_name"
                    value={draft.client_name}
                    onChange={(e) => setDraft({ ...draft, client_name: e.target.value })}
                  />
                  <Input
                    label="جوال المالك"
                    name="owner_phone"
                    inputMode="tel"
                    placeholder="05xxxxxxxx"
                    value={draft.owner_phone}
                    onChange={(e) => setDraft({ ...draft, owner_phone: e.target.value })}
                  />
                  <Input
                    label="بريد المالك"
                    name="owner_email"
                    type="email"
                    value={draft.owner_email}
                    onChange={(e) => setDraft({ ...draft, owner_email: e.target.value })}
                  />
                  <Input
                    label="الموقع"
                    name="location"
                    placeholder="الحي أو رابط الخريطة"
                    value={draft.location}
                    onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  />
                  <Select
                    label="المشرف"
                    name="supervisor_id"
                    value={draft.supervisor_id}
                    onChange={(e) => setDraft({ ...draft, supervisor_id: e.target.value })}
                    options={[
                      { value: "", label: "بدون مشرف" },
                      ...supervisors.map((p) => ({ value: p.id, label: p.full_name ?? "—" })),
                    ]}
                  />
                </div>

                <div className="field">
                  <span className="field-label">فريق المشروع ({draft.team.size})</span>
                  <div className="filters">
                    {employees.map((e) => (
                      <label key={e.id} className="u-row">
                        <Check
                          label={e.full_name}
                          checked={draft.team.has(e.id)}
                          onChange={(on) => toggleTeam(e.id, on)}
                        />
                        <span>{e.full_name}</span>
                        {e.specialty ? <Pill tone="neutral">{e.specialty}</Pill> : null}
                      </label>
                    ))}
                    {employees.length === 0 ? (
                      <span className="field-hint">أضف الموظفين أولاً من شاشة الموظفين.</span>
                    ) : null}
                  </div>
                </div>

                <div className="u-row">
                  <Button onClick={save} disabled={saving}>
                    {saving ? "جارٍ الحفظ..." : draft.id ? "حفظ التعديل" : "إضافة المشروع"}
                  </Button>
                  {draft.id ? (
                    <Button variant="ghost" onClick={() => setDraft(EMPTY)}>
                      إلغاء
                    </Button>
                  ) : null}
                </div>
              </div>
            </CardBody>
          </Card>
        ) : null}

        <Card>
          <CardBody>
            <div className="toolbar">
              <Input
                name="q"
                placeholder="ابحث باسم المشروع أو المالك..."
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </div>
          </CardBody>
          <Table>
            <thead>
              <tr>
                <th>المشروع</th>
                <th>المالك</th>
                <th>الجوال</th>
                <th>المشرف</th>
                <th>الفريق</th>
                <th>نشط</th>
                {canEdit ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {data === null ? (
                <EmptyRow colSpan={7} text="جارٍ التحميل..." />
              ) : shown.length === 0 ? (
                <EmptyRow colSpan={7} text="لا توجد مشاريع." />
              ) : (
                shown.map((s) => {
                  const team = members
                    .filter((m) => m.site_id === s.id)
                    .map((m) => empName.get(m.employee_id)?.full_name)
                    .filter(Boolean);
                  return (
                    <tr key={s.id}>
                      <td className="table-strong">{s.name}</td>
                      <td className="table-dim">{s.client_name ?? "—"}</td>
                      <td className="u-mono">{s.owner_phone ?? "—"}</td>
                      <td className="table-dim">
                        {s.supervisor_id ? supName.get(s.supervisor_id) ?? "—" : "—"}
                      </td>
                      <td className="table-dim" title={team.join("، ")}>
                        {team.length ? `${team.length} فني` : "—"}
                      </td>
                      <td>
                        {canEdit ? (
                          <Switch
                            label={`${s.name} نشط`}
                            checked={s.is_active}
                            onChange={(on) => void setActive(s, on)}
                          />
                        ) : s.is_active ? (
                          "نعم"
                        ) : (
                          "لا"
                        )}
                      </td>
                      {canEdit ? (
                        <td>
                          <Button variant="ghost" onClick={() => edit(s)}>
                            تعديل
                          </Button>
                        </td>
                      ) : null}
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
