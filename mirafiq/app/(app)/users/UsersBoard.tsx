"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, EmptyRow, Notice, PageHead, Select, Table } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useMyProfile } from "@/lib/useMyProfile";
import { ROLE_LABELS, USER_ROLES, type Employee, type Profile, type UserRole } from "@/lib/types";

type Data = { profiles: Profile[]; employees: Pick<Employee, "id" | "full_name">[] };

async function fetchAll(): Promise<Data & { error: string | null }> {
  const supabase = createClient();
  const [p, e] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at"),
    supabase.from("employees").select("id,full_name").eq("is_active", true).order("full_name"),
  ]);
  return {
    profiles: (p.data ?? []) as Profile[],
    employees: (e.data ?? []) as Data["employees"],
    error: p.error?.message ?? null,
  };
}

export function UsersBoard() {
  const { role: myRole, ready } = useMyProfile();
  const [data, setData] = useState<Data | null>(
    isSupabaseConfigured ? null : { profiles: [], employees: [] },
  );
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await fetchAll();
    if (d.error) setError(d.error);
    setData(d);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;
    void (async () => {
      const d = await fetchAll();
      if (!alive) return;
      if (d.error) setError(d.error);
      setData(d);
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function update(p: Profile, values: Partial<Pick<Profile, "role" | "employee_id">>) {
    setError(null);
    const { error } = await createClient().from("profiles").update(values).eq("id", p.id);
    if (error) {
      setError(error.message);
    } else {
      setSavedId(p.id);
    }
    await load();
  }

  const isAdmin = myRole === "admin";
  const employees = data?.employees ?? [];

  return (
    <>
      <PageHead
        title="المستخدمون"
        sub="دور كل شخص يحدد وش يشوف. الفني لازم ينربط بسجله في الموظفين عشان تظهر له مهامه."
      />

      <div className="u-stack">
        {ready && !isAdmin ? (
          <Notice tone="warn" title="للاطلاع فقط">
            تغيير الأدوار لمدير النظام.
          </Notice>
        ) : null}
        {error ? (
          <Notice tone="crit" title="ما تم الحفظ">
            {error}
          </Notice>
        ) : null}

        <Card>
          <Table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>الدور</th>
                <th>سجل الموظف</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data === null ? (
                <EmptyRow colSpan={4} text="جارٍ التحميل..." />
              ) : data.profiles.length === 0 ? (
                <EmptyRow colSpan={4} text="لا يوجد مستخدمون." />
              ) : (
                data.profiles.map((p) => (
                  <tr key={p.id}>
                    <td className="table-strong">{p.full_name ?? "—"}</td>
                    <td>
                      <Select
                        aria-label={`دور ${p.full_name ?? ""}`}
                        name={`role-${p.id}`}
                        value={p.role}
                        disabled={!isAdmin}
                        onChange={(e) => void update(p, { role: e.target.value as UserRole })}
                        options={USER_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
                      />
                    </td>
                    <td>
                      <Select
                        aria-label={`سجل موظف ${p.full_name ?? ""}`}
                        name={`emp-${p.id}`}
                        value={p.employee_id ?? ""}
                        disabled={!isAdmin}
                        onChange={(e) => void update(p, { employee_id: e.target.value || null })}
                        options={[
                          { value: "", label: "غير مربوط" },
                          ...employees.map((e) => ({ value: e.id, label: e.full_name })),
                        ]}
                      />
                    </td>
                    <td className="table-dim">{savedId === p.id ? "تم الحفظ" : ""}</td>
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
