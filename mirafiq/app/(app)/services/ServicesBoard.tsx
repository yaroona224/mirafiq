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
  Tabs,
} from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  FREQUENCIES,
  SERVICE_CATEGORIES,
  SPECIALTIES,
  type Frequency,
  type ServiceCategory,
  type ServiceType,
} from "@/lib/types";

type Draft = {
  id: string | null;
  name: string;
  specialty: string;
  category: ServiceCategory;
  default_frequency: Frequency;
};

const EMPTY: Draft = {
  id: null,
  name: "",
  specialty: "",
  category: "صيانة",
  default_frequency: "شهري",
};

async function fetchServices() {
  return createClient()
    .from("service_types")
    .select("*")
    .order("category")
    .order("name");
}

export function ServicesBoard() {
  const [rows, setRows] = useState<ServiceType[] | null>(isSupabaseConfigured ? null : []);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [category, setCategory] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await fetchServices();
    if (error) setError(error.message);
    setRows((data ?? []) as ServiceType[]);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;
    void (async () => {
      const { data, error } = await fetchServices();
      if (!alive) return;
      if (error) setError(error.message);
      setRows((data ?? []) as ServiceType[]);
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function save() {
    if (!draft.name.trim()) {
      setError("اكتب اسم الخدمة.");
      return;
    }
    setSaving(true);
    setError(null);
    const values = {
      name: draft.name.trim(),
      specialty: draft.specialty || null,
      category: draft.category,
      default_frequency: draft.default_frequency,
    };
    const supabase = createClient();
    const { error } = draft.id
      ? await supabase.from("service_types").update(values).eq("id", draft.id)
      : await supabase.from("service_types").insert(values);
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDraft(EMPTY);
    await load();
  }

  async function setActive(s: ServiceType, on: boolean) {
    const { error } = await createClient()
      .from("service_types")
      .update({ is_active: on })
      .eq("id", s.id);
    if (error) setError(error.message);
    await load();
  }

  const all = rows ?? [];
  const shown = category === "all" ? all : all.filter((r) => r.category === category);
  const tabs = [
    { value: "all", label: "الكل", count: all.length },
    ...SERVICE_CATEGORIES.map((c) => ({
      value: c,
      label: c,
      count: all.filter((r) => r.category === c).length,
    })),
  ];

  return (
    <>
      <PageHead
        title="الخدمات"
        sub="قائمة الخدمات اللي تنضاف للعقود. الفئة تحدد مكانها في التقرير الشهري، والتخصص يحدد الفني."
      />

      <div className="u-stack">
        {error ? (
          <Notice tone="crit" title="ما تم الحفظ">
            {error}
          </Notice>
        ) : null}

        <Card>
          <CardHead title={draft.id ? "تعديل خدمة" : "خدمة جديدة"} />
          <CardBody>
            <div className="form-grid">
              <Input
                label="اسم الخدمة"
                name="name"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              <Select
                label="الفئة"
                name="category"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value as ServiceCategory })}
                options={SERVICE_CATEGORIES}
              />
              <Select
                label="التخصص"
                name="specialty"
                value={draft.specialty}
                onChange={(e) => setDraft({ ...draft, specialty: e.target.value })}
                options={[
                  { value: "", label: "أي فني" },
                  ...SPECIALTIES.map((s) => ({ value: s, label: s })),
                ]}
              />
              <Select
                label="التكرار المعتاد"
                name="default_frequency"
                value={draft.default_frequency}
                onChange={(e) =>
                  setDraft({ ...draft, default_frequency: e.target.value as Frequency })
                }
                options={FREQUENCIES}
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

        <Tabs label="فئة الخدمة" items={tabs} value={category} onChange={setCategory} />

        <Card>
          <Table>
            <thead>
              <tr>
                <th>الخدمة</th>
                <th>الفئة</th>
                <th>التخصص</th>
                <th>التكرار المعتاد</th>
                <th>نشطة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows === null ? (
                <EmptyRow colSpan={6} text="جارٍ التحميل..." />
              ) : shown.length === 0 ? (
                <EmptyRow colSpan={6} text="لا توجد خدمات." />
              ) : (
                shown.map((r) => (
                  <tr key={r.id}>
                    <td className="table-strong">{r.name}</td>
                    <td>
                      <Pill tone="neutral">{r.category}</Pill>
                    </td>
                    <td className="table-dim">{r.specialty ?? "أي فني"}</td>
                    <td className="table-dim">{r.default_frequency}</td>
                    <td>
                      <Switch
                        label={`${r.name} نشطة`}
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
                            name: r.name,
                            specialty: r.specialty ?? "",
                            category: r.category,
                            default_frequency: r.default_frequency,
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
