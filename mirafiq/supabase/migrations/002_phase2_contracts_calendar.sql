-- ============================================================================
--  المرحلة الثانية — العقود وخطة العمل والكاليندر
--
--  كيف تُشغّله:
--    بعد 001_phase1_foundation.sql:  SQL Editor > New query > الصق > Run
--
--  إضافة فقط: لا يحذف أي جدول أو عمود أو بيانات موجودة. آمن للتشغيل أكثر من مرة.
--
--  الفكرة:
--    المبيعات تضيف العقد وخدماته وتكرار كل خدمة
--      → contract_schedule() تحسب كل التواريخ طول مدة العقد
--      → generate_contract_tasks() تحوّلها مهام في جدول tasks الحالي
--      → assign_task() توكّل كل مهمة لفني حسب التخصص والمشروع والضغط
-- ============================================================================


-- ============================================================================
--  1) العقود
-- ============================================================================

create table if not exists public.contracts (
  id           uuid        primary key default gen_random_uuid(),
  site_id      uuid        not null references public.sites(id) on delete restrict,
  code         text        unique,
  start_date   date        not null,
  end_date     date        not null,
  off_days     int[]       not null default '{5}',   -- أيام الإجازة الأسبوعية: 0 أحد … 5 جمعة 6 سبت
  visit_day    int,                                   -- يوم الزيارة الشهري: يجمع الخدمات الشهرية في يوم واحد
  status       text        not null default 'مسودة',
  notes        text,
  created_by   uuid        references public.profiles(id) on delete set null default auth.uid(),
  generated_at timestamptz,
  created_at   timestamptz not null default now(),
  constraint contracts_dates_check     check (end_date >= start_date),
  constraint contracts_status_check    check (status in ('مسودة', 'ساري', 'منتهي')),
  constraint contracts_visit_day_check check (visit_day is null or visit_day between 1 and 28)
);

create index if not exists contracts_site_idx on public.contracts (site_id);
create index if not exists contracts_end_idx  on public.contracts (end_date);


-- ---------------------------------------------------------- خدمات العقد ----
create table if not exists public.contract_services (
  id              uuid        primary key default gen_random_uuid(),
  contract_id     uuid        not null references public.contracts(id)     on delete cascade,
  service_type_id uuid        not null references public.service_types(id) on delete restrict,
  frequency       text        not null,
  weekday         int,        -- للأسبوعي: 0 أحد … 6 سبت. فارغ = يوم بداية العقد
  month_day       int,        -- للشهري وما فوق. فارغ = يوم الزيارة في العقد
  notes           text,
  created_at      timestamptz not null default now(),
  constraint contract_services_unique          unique (contract_id, service_type_id),
  constraint contract_services_frequency_check check (frequency in ('يومي', 'أسبوعي', 'شهري', 'ربع سنوي', 'سنوي')),
  constraint contract_services_weekday_check   check (weekday   is null or weekday   between 0 and 6),
  constraint contract_services_month_day_check check (month_day is null or month_day between 1 and 31)
);

create index if not exists contract_services_contract_idx on public.contract_services (contract_id);


-- ------------------------------------------------- الإجازات والغياب ----
-- employee_id فارغ = إجازة رسمية للكل (المواعيد تنتقل لأقرب يوم عمل)
-- employee_id معبّى = غياب فني (مهامه تتوكّل لغيره)
create table if not exists public.time_off (
  id          uuid        primary key default gen_random_uuid(),
  employee_id uuid        references public.employees(id) on delete cascade,
  starts_on   date        not null,
  ends_on     date        not null,
  reason      text,
  created_at  timestamptz not null default now(),
  constraint time_off_dates_check check (ends_on >= starts_on)
);

create index if not exists time_off_range_idx on public.time_off (starts_on, ends_on);


-- ============================================================================
--  2) المهام: أعمدة جديدة على الجدول الحالي
--  المهام القديمة تبقى كما هي ويصير مصدرها «يدوي».
-- ============================================================================

alter table public.tasks add column if not exists due_date            date;
alter table public.tasks add column if not exists source              text not null default 'يدوي';
alter table public.tasks add column if not exists contract_id         uuid references public.contracts(id)         on delete set null;
alter table public.tasks add column if not exists contract_service_id uuid references public.contract_services(id) on delete set null;

alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source in ('يدوي', 'عقد', 'جودة'));

create index if not exists tasks_due_idx      on public.tasks (due_date);
create index if not exists tasks_contract_idx on public.tasks (contract_id);

-- مهمة واحدة لكل خدمة في كل يوم: يخلي التوليد يتعاد بأمان.
create unique index if not exists tasks_service_day_uidx
  on public.tasks (contract_service_id, due_date)
  where contract_service_id is not null;


-- ============================================================================
--  3) يوم عمل أو إجازة؟
-- ============================================================================

create or replace function public.is_off_day(p_day date, p_off_days int[])
returns boolean
language sql
stable
set search_path = public
as $$
  select extract(dow from p_day)::int = any(p_off_days)
      or exists (
        select 1 from public.time_off t
        where t.employee_id is null and p_day between t.starts_on and t.ends_on
      )
$$;

-- أقرب يوم عمل: للأمام، وإذا تعدّى نهاية العقد يرجع للخلف.
create or replace function public.next_work_day(p_day date, p_off_days int[], p_last date)
returns date
language plpgsql
stable
set search_path = public
as $$
declare
  d date := p_day;
begin
  while public.is_off_day(d, p_off_days) and d <= p_last loop
    d := d + 1;
  end loop;
  if d <= p_last then
    return d;
  end if;
  d := p_day;
  while public.is_off_day(d, p_off_days) and d > p_day - 14 loop
    d := d - 1;
  end loop;
  return d;
end;
$$;


-- ============================================================================
--  4) جدول المواعيد: كل تاريخ لكل خدمة طول مدة العقد
--  تُستخدم للمعاينة قبل الاعتماد، وللتوليد نفسه — منطق واحد في مكان واحد.
-- ============================================================================

create or replace function public.contract_schedule(p_contract uuid)
returns table (contract_service_id uuid, due_date date)
language plpgsql
stable
set search_path = public
as $$
declare
  c   public.contracts;
  cs  public.contract_services;
  d   date;
  k   int;
  stp int;
  anchor int;
  m_start date;
begin
  select * into c from public.contracts where id = p_contract;
  if not found then
    return;
  end if;

  for cs in select * from public.contract_services where contract_id = p_contract loop

    if cs.frequency = 'يومي' then
      return query
        select cs.id, g::date
        from generate_series(c.start_date, c.end_date, interval '1 day') g
        where not public.is_off_day(g::date, c.off_days);

    elsif cs.frequency = 'أسبوعي' then
      d := c.start_date;
      if cs.weekday is not null then
        d := c.start_date + ((cs.weekday - extract(dow from c.start_date)::int + 7) % 7);
      end if;
      while d <= c.end_date loop
        contract_service_id := cs.id;
        due_date := public.next_work_day(d, c.off_days, c.end_date);
        return next;
        d := d + 7;
      end loop;

    else
      stp := case cs.frequency when 'شهري' then 1 when 'ربع سنوي' then 3 else 12 end;
      anchor := coalesce(cs.month_day, c.visit_day, extract(day from c.start_date)::int);
      k := 0;
      loop
        m_start := (date_trunc('month', c.start_date) + make_interval(months => k * stp))::date;
        exit when m_start > c.end_date;
        -- اليوم المطلوب، أو آخر الشهر إذا الشهر أقصر
        d := least(
          m_start + (anchor - 1),
          (m_start + interval '1 month - 1 day')::date
        );
        if d >= c.start_date and d <= c.end_date then
          contract_service_id := cs.id;
          due_date := public.next_work_day(d, c.off_days, c.end_date);
          return next;
        end if;
        k := k + 1;
      end loop;
    end if;

  end loop;
end;
$$;


-- ============================================================================
--  5) التوكيل التلقائي
--  الترتيب: التخصص المطلوب ← عضو في فريق المشروع ← غير غايب ← أقل مهام ذاك اليوم.
--  ما فيه فني مناسب؟ تبقى المهمة بلا فني وتظهر للمشرف، ولا تتوكّل عشوائياً.
-- ============================================================================

create or replace function public.pick_employee(p_site uuid, p_specialty text, p_day date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select e.id
  from public.employees e
  where e.is_active
    and (p_specialty is null or p_specialty = 'عام' or e.specialty = p_specialty)
    and not exists (
      select 1 from public.time_off t
      where t.employee_id = e.id and p_day between t.starts_on and t.ends_on
    )
  order by
    exists (
      select 1 from public.project_members pm
      where pm.site_id = p_site and pm.employee_id = e.id
    ) desc,
    (select count(*) from public.tasks t2 where t2.employee_id = e.id and t2.due_date = p_day) asc,
    e.full_name
  limit 1
$$;

-- يوكّل المهام الجديدة اللي بلا فني في فترة (ولمشروع معيّن إذا انطلب).
create or replace function public._assign_open_tasks(p_from date, p_to date, p_site uuid default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  n int := 0;
  emp uuid;
begin
  for t in
    select tk.id, tk.site_id, tk.due_date, st.specialty
    from public.tasks tk
    left join public.contract_services cs on cs.id = tk.contract_service_id
    left join public.service_types st     on st.id = cs.service_type_id
    where tk.employee_id is null
      and tk.status = 'جديد'
      and tk.due_date between p_from and p_to
      and (p_site is null or tk.site_id = p_site)
    order by tk.due_date
  loop
    emp := public.pick_employee(t.site_id, t.specialty, t.due_date);
    if emp is not null then
      update public.tasks set employee_id = emp where id = t.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

create or replace function public.assign_open_tasks(p_from date, p_to date, p_site uuid default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role('admin', 'sales', 'supervisor', 'maintenance_manager') then
    raise exception 'التوكيل للمشرف أو مسؤول الصيانة';
  end if;
  return public._assign_open_tasks(p_from, p_to, p_site);
end;
$$;


-- ============================================================================
--  6) توليد مهام العقد
--  - يتعاد بأمان: المهام المنجزة أو الجارية ما تنلمس.
--  - تعديل العقد ثم إعادة التوليد: يشيل بس المواعيد المستقبلية «الجديدة»
--    اللي ما عادت في الخطة، ويضيف الناقص.
--  - التوليد من اليوم فصاعداً: العقود القديمة ما تتعبّى بمهام فايتة.
-- ============================================================================

create or replace function public._generate_contract_tasks(p_contract uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.contracts;
  inserted int;
  from_day date;
begin
  select * into c from public.contracts where id = p_contract;
  if not found then
    raise exception 'العقد غير موجود';
  end if;

  from_day := greatest(c.start_date, current_date);

  create temp table if not exists _sched (contract_service_id uuid, due_date date) on commit drop;
  delete from _sched;
  insert into _sched select distinct s.contract_service_id, s.due_date
    from public.contract_schedule(p_contract) s
    where s.due_date >= from_day;

  delete from public.tasks tk
  where tk.contract_id = p_contract
    and tk.source = 'عقد'
    and tk.status = 'جديد'
    and tk.due_date >= from_day
    and not exists (
      select 1 from _sched s
      where s.contract_service_id = tk.contract_service_id and s.due_date = tk.due_date
    );

  insert into public.tasks
    (code, title, site_id, kind, status, due_date, source, contract_id, contract_service_id)
  select
    'PM-' || to_char(s.due_date, 'YYMMDD') || '-' ||
      upper(left(md5(s.contract_service_id::text || s.due_date::text), 6)),
    st.name,
    c.site_id,
    'وقائية',
    'جديد',
    s.due_date,
    'عقد',
    p_contract,
    s.contract_service_id
  from _sched s
  join public.contract_services cs on cs.id = s.contract_service_id
  join public.service_types st     on st.id = cs.service_type_id
  on conflict (contract_service_id, due_date) where contract_service_id is not null do nothing;

  get diagnostics inserted = row_count;

  update public.contracts
  set status = case when status = 'مسودة' then 'ساري' else status end,
      generated_at = now()
  where id = p_contract;

  perform public._assign_open_tasks(from_day, c.end_date, c.site_id);

  return inserted;
end;
$$;

create or replace function public.generate_contract_tasks(p_contract uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role('admin', 'sales', 'supervisor', 'maintenance_manager') then
    raise exception 'اعتماد خطة العقد للمبيعات أو الإدارة';
  end if;
  return public._generate_contract_tasks(p_contract);
end;
$$;


-- ============================================================================
--  7) الإجازات تحرّك المواعيد تلقائياً
--  إجازة رسمية → إعادة توليد العقود السارية (المواعيد تنتقل لأقرب يوم عمل)،
--                وحذفها يرجّع المواعيد لأيامها
--  غياب فني   → مهامه الجديدة في فترة الغياب تتوكّل لغيره
-- ============================================================================

create or replace function public.on_time_off_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.time_off := coalesce(new, old);
  k uuid;
begin
  if r.employee_id is null then
    -- إضافة إجازة أو حذفها: إعادة توليد العقود السارية في الفترة.
    for k in
      select id from public.contracts
      where status = 'ساري' and end_date >= r.starts_on and start_date <= r.ends_on
    loop
      perform public._generate_contract_tasks(k);
    end loop;
  elsif tg_op = 'INSERT' then
    update public.tasks
    set employee_id = null
    where employee_id = r.employee_id
      and status = 'جديد'
      and due_date between r.starts_on and r.ends_on;
    perform public._assign_open_tasks(r.starts_on, r.ends_on, null);
  end if;
  return r;
end;
$$;

drop trigger if exists time_off_apply on public.time_off;
create trigger time_off_apply
  after insert or delete on public.time_off
  for each row execute function public.on_time_off_change();


-- ============================================================================
--  7ب) أرقام الكاليندر: عدد المهام لكل يوم (للعرض السنوي بدون جلب آلاف الصفوف)
-- ============================================================================

create or replace function public.calendar_day_counts(
  p_from date, p_to date, p_site uuid default null, p_employee uuid default null
)
returns table (day date, total int, done int, unassigned int)
language sql
stable
set search_path = public
as $$
  select t.due_date,
         count(*)::int,
         count(*) filter (where t.status = 'منتهي')::int,
         count(*) filter (where t.employee_id is null)::int
  from public.tasks t
  where t.due_date between p_from and p_to
    and (p_site is null or t.site_id = p_site)
    and (p_employee is null or t.employee_id = p_employee)
  group by t.due_date
  order by t.due_date
$$;

grant execute on function public.calendar_day_counts(date, date, uuid, uuid) to authenticated;

-- إنجاز كل عقد: كل المهام والمنجز منها.
create or replace function public.contract_task_counts()
returns table (contract_id uuid, total int, done int)
language sql
stable
set search_path = public
as $$
  select t.contract_id, count(*)::int, count(*) filter (where t.status = 'منتهي')::int
  from public.tasks t
  where t.contract_id is not null
  group by t.contract_id
$$;

grant execute on function public.contract_task_counts() to authenticated;


-- ============================================================================
--  8) RLS
-- ============================================================================

alter table public.contracts         enable row level security;
alter table public.contract_services enable row level security;
alter table public.time_off          enable row level security;

drop policy if exists contracts_read  on public.contracts;
drop policy if exists contracts_write on public.contracts;
create policy contracts_read on public.contracts
  for select to authenticated using (true);
create policy contracts_write on public.contracts
  for all to authenticated
  using (public.has_role('admin', 'sales'))
  with check (public.has_role('admin', 'sales'));

drop policy if exists contract_services_read  on public.contract_services;
drop policy if exists contract_services_write on public.contract_services;
create policy contract_services_read on public.contract_services
  for select to authenticated using (true);
create policy contract_services_write on public.contract_services
  for all to authenticated
  using (public.has_role('admin', 'sales'))
  with check (public.has_role('admin', 'sales'));

drop policy if exists time_off_read  on public.time_off;
drop policy if exists time_off_write on public.time_off;
create policy time_off_read on public.time_off
  for select to authenticated using (true);
create policy time_off_write on public.time_off
  for all to authenticated
  using (public.has_role('admin', 'supervisor', 'maintenance_manager'))
  with check (public.has_role('admin', 'supervisor', 'maintenance_manager'));

grant execute on function public.contract_schedule(uuid)                to authenticated;
grant execute on function public.generate_contract_tasks(uuid)          to authenticated;
grant execute on function public.assign_open_tasks(date, date, uuid)    to authenticated;

-- الدوال الداخلية (تبدأ بـ _) ما تنادى من التطبيق مباشرة.
revoke execute on function public._generate_contract_tasks(uuid)        from public, anon, authenticated;
revoke execute on function public._assign_open_tasks(date, date, uuid)  from public, anon, authenticated;
revoke execute on function public.pick_employee(uuid, text, date)       from public, anon, authenticated;


-- ============================================================================
--  تم. تجربة سريعة بعد إضافة عقد من التطبيق:
--    select * from public.contract_schedule('<id العقد>') order by 2;
-- ============================================================================
