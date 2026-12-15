"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHead,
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
import { SPECIALTIES, type Employee } from "@/lib/types";

type Draft = {
  id: string | null;
  full_name: string;
  phone: string;
  job_title: string;
  specialty: string;
};

const EMPTY: Draft = { id: null, full_name: "", phone: "", job_title: "", specialty: "" };

export function EmployeesBoard() {
  const [rows, setRows] = useState<Employee[] | null>(isSupabaseConfigured ? null : []);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [term, setTerm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await createClient()
      .from("employees")
      .select("*")
      .order("is_active", { ascending: false })
      .order("full_name");
    if (error) setError(error.message);
    setRows((data ?? []) as Employee[]);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;
    void (async () => {
      const { data, error } = await createClient()
        .from("employees")
        .select("*")
        .order("is_active", { ascending: false })
        .order("full_name");
      if (!alive) return;
      if (error) setError(error.message);
      setRows((data ?? []) as Employee[]);
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function save() {
    if (!draft.full_name.trim()) {
      setError("اكتب اسم الموظف.");
      return;
    }
    setSaving(true);
    setError(null);
    const values = {
      full_name: draft.full_name.trim(),
      phone: draft.phone.trim() || null,
      job_title: draft.job_title.trim() || null,
      specialty: draft.specialty || null,
    };
    const supabase = createClient();
    const { error } = draft.id
      ? await supabase.from("employees").update(values).eq("id", draft.id)
      : await supabase.from("employees").insert(values);
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDraft(EMPTY);
    await load();
  }

  async function setActive(e: Employee, on: boolean) {
    const { error } = await createClient()
      .from("employees")
      .update({ is_active: on })
      .eq("id", e.id);
    if (error) setError(error.message);
    await load();
  }

  const q = term.trim();
  const shown = (rows ?? []).filter(
    (r) =>
      !q ||
      r.full_name.includes(q) ||
      (r.specialty ?? "").includes(q) ||
      (r.phone ?? "").includes(q),
  );

  return (
    <>
      <PageHead
        title="الموظفون"
        sub="التخصص يحدد أي مهام تتوكّل للفني تلقائياً. نعطّل الموظف ولا نحذفه."
      />

      <div className="u-stack">
        {error ? (
          <Notice tone="crit" title="ما تم الحفظ">
            {error}
          </Notice>
        ) : null}

        <Card>
          <CardHead title={draft.id ? "تعديل موظف" : "موظف جديد"} />
          <CardBody>
            <div className="form-grid">
              <Input
                label="الاسم"
                name="full_name"
                value={draft.full_name}
                onChange={(e) => setDraft({ ...draft, full_name: e.target.value })}
              />
              <Input
                label="الجوال"
                name="phone"
                inputMode="tel"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              />
              <Input
                label="المسمى الوظيفي"
                name="job_title"
                placeholder="فني تكييف، كهربائي…"
                value={draft.job_title}
                onChange={(e) => setDraft({ ...draft, job_title: e.target.value })}
              />
              <Select
                label="التخصص"
                name="specialty"
                value={draft.specialty}
                onChange={(e) => setDraft({ ...draft, specialty: e.target.value })}
                options={[
                  { value: "", label: "بدون تخصص" },
                  ...SPECIALTIES.map((s) => ({ value: s, label: s })),
                ]}
              />
              <div className="u-row">
                <Button onClick={save} disabled={saving}>
                  {saving ? "جارٍ الحفظ..." : draft.id ? "حفظ التعديل" : "إضافة"}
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

        <Card>
          <CardBody>
            <div className="toolbar">
              <Input
                name="q"
                placeholder="ابحث بالاسم أو التخصص أو الجوال..."
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </div>
          </CardBody>
          <Table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>الجوال</th>
                <th>المسمى</th>
                <th>التخصص</th>
                <th>نشط</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows === null ? (
                <EmptyRow colSpan={6} text="جارٍ التحميل..." />
              ) : shown.length === 0 ? (
                <EmptyRow colSpan={6} text="لا يوجد موظفون." />
              ) : (
                shown.map((r) => (
                  <tr key={r.id}>
                    <td className="table-strong">{r.full_name}</td>
                    <td className="u-mono">{r.phone ?? "—"}</td>
                    <td className="table-dim">{r.job_title ?? "—"}</td>
                    <td>
                      {r.specialty ? <Pill tone="neutral">{r.specialty}</Pill> : <span className="table-dim">—</span>}
                    </td>
                    <td>
                      <Switch
                        label={`${r.full_name} نشط`}
                        checked={r.is_active}
                        onChange={(on) => void setActive(r, on)}
                      />
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setDraft({
                            id: r.id,
                            full_name: r.full_name,
                            phone: r.phone ?? "",
                            job_title: r.job_title ?? "",
                            specialty: r.specialty ?? "",
                          })
                        }
                      >
                        تعديل
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
