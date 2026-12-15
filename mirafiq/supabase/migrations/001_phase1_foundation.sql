-- ============================================================================
--  المرحلة الأولى — الأساس والهوية
--  (خطة العمل والكاليندر + الجودة داخل نظام حلول)
--
--  كيف تُشغّله:
--    بعد schema.sql:  Supabase Dashboard > SQL Editor > New query > الصق > Run
--
--  إضافة فقط: لا يحذف أي جدول أو عمود أو صف. آمن للتشغيل أكثر من مرة.
-- ============================================================================


-- ============================================================================
--  1) الأدوار
--  الأدوار الثلاثة الحالية تبقى كما هي، وتنضاف ثلاثة:
--    sales               المبيعات — إضافة العقود
--    quality             الجودة — اطلاع على الكل والتقارير
--    maintenance_manager مسؤول الصيانة — موافقة توجيه الفنيين
-- ============================================================================

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'supervisor', 'technician', 'sales', 'quality', 'maintenance_manager'));

-- ربط حساب الدخول بسجل الموظف (للفني: يشوف مهامه هو).
alter table public.profiles add column if not exists employee_id uuid
  references public.employees(id) on delete set null;
alter table public.profiles add column if not exists phone text;

create unique index if not exists profiles_employee_uidx
  on public.profiles (employee_id) where employee_id is not null;


-- ============================================================================
--  2) دوال الصلاحيات
--  security definer حتى لا تدخل سياسات profiles في حلقة على نفسها.
-- ============================================================================

create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.has_role(variadic roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role = any(roles) from public.profiles where id = auth.uid()), false)
$$;

grant execute on function public.app_role()          to authenticated;
grant execute on function public.has_role(text[])    to authenticated;


-- ============================================================================
--  3) الموظفون: التخصص
-- ============================================================================

alter table public.employees add column if not exists specialty text;
create index if not exists employees_specialty_idx on public.employees (specialty);


-- ============================================================================
--  4) المواقع = المشاريع: بيانات المالك والمشرف
--  client_name الموجود يبقى اسم المالك.
-- ============================================================================

alter table public.sites add column if not exists owner_phone   text;
alter table public.sites add column if not exists owner_email   text;
alter table public.sites add column if not exists location      text;
alter table public.sites add column if not exists supervisor_id uuid
  references public.profiles(id) on delete set null;

create index if not exists sites_supervisor_idx on public.sites (supervisor_id);


-- ============================================================================
--  5) كتالوج الخدمات
--  category تقسّم التقرير الشهري: صيانة / مراجعة دورية / زراعة / نظافة / أخرى
-- ============================================================================

create table if not exists public.service_types (
  id                uuid        primary key default gen_random_uuid(),
  name              text        not null unique,
  specialty         text,
  category          text        not null default 'صيانة',
  default_frequency text        not null default 'شهري',
  is_active         boolean     not null default true,
  created_at        timestamptz not null default now(),
  constraint service_types_category_check
    check (category in ('صيانة', 'مراجعة دورية', 'زراعة', 'نظافة', 'أخرى')),
  constraint service_types_frequency_check
    check (default_frequency in ('يومي', 'أسبوعي', 'شهري', 'ربع سنوي', 'سنوي'))
);

insert into public.service_types (name, specialty, category, default_frequency) values
  ('نظافة يومية للمرافق العامة',     'نظافة',       'نظافة',          'يومي'),
  ('تنظيف الأسطح والمناور',          'نظافة',       'نظافة',          'شهري'),
  ('تنظيف خزانات المياه',            'سباكة',       'صيانة',          'ربع سنوي'),
  ('صيانة وحدات التكييف',            'تكييف',       'صيانة',          'شهري'),
  ('تنظيف فلاتر التكييف',            'تكييف',       'صيانة',          'شهري'),
  ('فحص اللوحات الكهربائية',         'كهرباء',      'مراجعة دورية',   'ربع سنوي'),
  ('فحص الإنارة الخارجية والداخلية', 'كهرباء',      'مراجعة دورية',   'شهري'),
  ('فحص شبكة السباكة والتسريبات',    'سباكة',       'مراجعة دورية',   'شهري'),
  ('صيانة المضخات',                  'سباكة',       'صيانة',          'شهري'),
  ('صيانة المصاعد',                  'مصاعد',       'صيانة',          'شهري'),
  ('فحص أنظمة إنذار ومكافحة الحريق', 'إنذار حريق',  'مراجعة دورية',   'ربع سنوي'),
  ('ري وتقليم المزروعات',            'زراعة',       'زراعة',          'أسبوعي'),
  ('تسميد ومكافحة آفات',             'زراعة',       'زراعة',          'ربع سنوي'),
  ('مكافحة الحشرات',                 'مكافحة حشرات','أخرى',           'شهري'),
  ('جولة تفقدية شاملة',              'عام',         'مراجعة دورية',   'أسبوعي')
on conflict (name) do nothing;


-- ============================================================================
--  6) فريق المشروع: من يشتغل في أي مشروع
--  التوكيل التلقائي يختار من هنا أولاً حسب التخصص.
-- ============================================================================

create table if not exists public.project_members (
  id          uuid        primary key default gen_random_uuid(),
  site_id     uuid        not null references public.sites(id)     on delete cascade,
  employee_id uuid        not null references public.employees(id) on delete cascade,
  is_primary  boolean     not null default false,
  created_at  timestamptz not null default now(),
  constraint project_members_unique unique (site_id, employee_id)
);

create index if not exists project_members_employee_idx on public.project_members (employee_id);


-- ============================================================================
--  7) RLS للجداول الجديدة + إدارة الأدوار
--  الجداول القديمة تبقى بسياساتها الحالية في هذه المرحلة.
-- ============================================================================

alter table public.service_types   enable row level security;
alter table public.project_members enable row level security;

drop policy if exists service_types_read  on public.service_types;
drop policy if exists service_types_write on public.service_types;
create policy service_types_read on public.service_types
  for select to authenticated using (true);
create policy service_types_write on public.service_types
  for all to authenticated
  using (public.has_role('admin', 'sales', 'quality'))
  with check (public.has_role('admin', 'sales', 'quality'));

drop policy if exists project_members_read  on public.project_members;
drop policy if exists project_members_write on public.project_members;
create policy project_members_read on public.project_members
  for select to authenticated using (true);
create policy project_members_write on public.project_members
  for all to authenticated
  using (public.has_role('admin', 'supervisor', 'maintenance_manager'))
  with check (public.has_role('admin', 'supervisor', 'maintenance_manager'));

-- مدير النظام يعدّل أدوار الجميع. (سياسة تعديل الشخص لنفسه الحالية تبقى.)
drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles
  for update to authenticated
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

-- الشخص لا يرفع دوره بنفسه: سياسة profiles_write تسمح له بتعديل صفّه،
-- فهذا الحارس يمنع تغيير role و employee_id إلا من مدير النظام.
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.role is distinct from old.role or new.employee_id is distinct from old.employee_id)
     and auth.uid() is not null
     and not public.has_role('admin') then
    raise exception 'تغيير الدور أو ربط الموظف لمدير النظام فقط';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_profile_role();


-- ============================================================================
--  8) أول مدير نظام
--  إذا ما فيه أي admin، أقدم حساب يصير admin حتى يقدر يوزّع الأدوار.
--  لا يغيّر شيئاً إذا كان فيه admin.
-- ============================================================================

update public.profiles
set role = 'admin'
where id = (select id from public.profiles order by created_at limit 1)
  and not exists (select 1 from public.profiles where role = 'admin');


-- ============================================================================
--  9) هوية كلين حلول
--  تتطبّق فقط إذا كانت الهوية ما زالت الافتراضية، فما تمسح أي تخصيص سابق.
-- ============================================================================

update public.brand_settings
set company_name    = 'كلين حلول',
    logo_url        = '/brand/hulul-mark-white.png',
    logo_letter     = 'ح',
    color_primary   = '#3D2451',
    color_secondary = '#8A2A3F',
    font_family     = 'IBM Plex Sans Arabic'
where id = 1
  and company_name = 'شركة المرافق';


-- ============================================================================
--  تم. تحقّق:
--    select * from public.service_types;      -- 15 خدمة
--    select id, full_name, role from public.profiles;
-- ============================================================================
