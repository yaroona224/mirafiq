"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Profile } from "@/lib/types";

/**
 * ملف المستخدم الحالي ودوره.
 * يرجع null إذا ما انربطت قاعدة البيانات أو ما انقرأ الملف بعد
 * (مثلاً قبل تشغيل ترحيل المرحلة الأولى) — وقتها الشاشات تتصرف كما كانت.
 */
export function useMyProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(!isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;

    void (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        if (alive) setReady(true);
        return;
      }
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (!alive) return;
      setProfile((data as Profile) ?? null);
      setReady(true);
    })();

    return () => {
      alive = false;
    };
  }, []);

  return { profile, role: profile?.role ?? null, ready };
}
