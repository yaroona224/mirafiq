/**
 * أنواع البيانات — تطابق أعمدة الجداول في supabase/schema.sql حرفياً.
 * أي تعديل هنا يجب أن يقابله تعديل في schema.sql و docs/schema.md.
 */

export type TaskStatus = "جديد" | "جاري" | "منتهي";
export type TaskKind = "وقائية" | "تصحيحية" | "طارئة";
export type UserRole =
  | "admin"
  | "supervisor"
  | "technician"
  | "sales"
  | "quality"
  | "maintenance_manager";

export const USER_ROLES: UserRole[] = [
  "admin",
  "supervisor",
  "technician",
  "sales",
  "quality",
  "maintenance_manager",
];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "مدير النظام",
  supervisor: "مشرف",
  technician: "فني",
  sales: "مبيعات",
  quality: "جودة",
  maintenance_manager: "مسؤول الصيانة",
};

export const SPECIALTIES = [
  "تكييف",
  "كهرباء",
  "سباكة",
  "نظافة",
  "زراعة",
  "مصاعد",
  "إنذار حريق",
  "مكافحة حشرات",
  "عام",
] as const;

export type ServiceCategory = "صيانة" | "مراجعة دورية" | "زراعة" | "نظافة" | "أخرى";
export const SERVICE_CATEGORIES: ServiceCategory[] = [
  "صيانة",
  "مراجعة دورية",
  "زراعة",
  "نظافة",
  "أخرى",
];

export type Frequency = "يومي" | "أسبوعي" | "شهري" | "ربع سنوي" | "سنوي";
export const FREQUENCIES: Frequency[] = ["يومي", "أسبوعي", "شهري", "ربع سنوي", "سنوي"];

export const TASK_STATUSES: TaskStatus[] = ["جديد", "جاري", "منتهي"];
export const TASK_KINDS: TaskKind[] = ["وقائية", "تصحيحية", "طارئة"];

export type Brand = {
  id: number;
  company_name: string;
  logo_url: string | null;
  logo_letter: string;
  color_primary: string;
  color_secondary: string;
  radius: number;
  font_family: string;
};

export type Employee = {
  id: string;
  full_name: string;
  phone: string | null;
  job_title: string | null;
  specialty: string | null;
  is_active: boolean;
  created_at: string;
};

export type Site = {
  id: string;
  name: string;
  client_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  location: string | null;
  supervisor_id: string | null;
  is_active: boolean;
  created_at: string;
};

export type Task = {
  id: string;
  code: string | null;
  title: string;
  site_id: string | null;
  employee_id: string | null;
  kind: TaskKind;
  status: TaskStatus;
  due_date: string | null;
  source: TaskSource;
  contract_id: string | null;
  contract_service_id: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  full_name: string | null;
  role: UserRole;
  employee_id: string | null;
  phone: string | null;
  created_at: string;
};

export type ServiceType = {
  id: string;
  name: string;
  specialty: string | null;
  category: ServiceCategory;
  default_frequency: Frequency;
  is_active: boolean;
  created_at: string;
};

export type ProjectMember = {
  id: string;
  site_id: string;
  employee_id: string;
  is_primary: boolean;
  created_at: string;
};

export type TaskSource = "يدوي" | "عقد" | "جودة";

export type ContractStatus = "مسودة" | "ساري" | "منتهي";

export type Contract = {
  id: string;
  site_id: string;
  code: string | null;
  start_date: string;
  end_date: string;
  off_days: number[];
  visit_day: number | null;
  status: ContractStatus;
  notes: string | null;
  created_by: string | null;
  generated_at: string | null;
  created_at: string;
};

export type ContractService = {
  id: string;
  contract_id: string;
  service_type_id: string;
  frequency: Frequency;
  weekday: number | null;
  month_day: number | null;
  notes: string | null;
  created_at: string;
};

export type TimeOff = {
  id: string;
  employee_id: string | null;
  starts_on: string;
  ends_on: string;
  reason: string | null;
  created_at: string;
};

/** أيام الأسبوع بترتيب Postgres: 0 = الأحد. */
export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
