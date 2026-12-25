-- Migration 000010: Supabase-backed timetable slots per class/group
-- Replaces the legacy Django timetable dependency so admin-created groups
-- and teacher assignments appear immediately in /enseignant/emploi-du-temps.

create table if not exists public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid references public.profiles(id) on delete set null,
  day_of_week integer not null check (day_of_week between 1 and 7),
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  subject text not null,
  room text not null default '',
  teacher_name text not null default '',
  slot_type text not null default 'course' check (slot_type in ('course', 'exam', 'lab')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint timetable_slots_time_order check (end_time > start_time)
);

create index if not exists idx_timetable_slots_class_day
  on public.timetable_slots (class_id, day_of_week, start_time);

drop trigger if exists set_timetable_slots_updated_at on public.timetable_slots;
create trigger set_timetable_slots_updated_at
  before update on public.timetable_slots
  for each row execute function public.set_updated_at();

alter table public.timetable_slots enable row level security;

drop policy if exists timetable_slots_admin_all on public.timetable_slots;
create policy timetable_slots_admin_all
  on public.timetable_slots
  for all
  to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists timetable_slots_teacher_manage on public.timetable_slots;
create policy timetable_slots_teacher_manage
  on public.timetable_slots
  for all
  to authenticated
  using (
    public.current_user_role() = 'teacher'
    and (
      exists (
        select 1
        from public.class_teachers ct
        where ct.class_id = timetable_slots.class_id
          and ct.teacher_id = auth.uid()
      )
      or exists (
        select 1
        from public.classes c
        where c.id = timetable_slots.class_id
          and c.teacher_id = auth.uid()
      )
    )
  )
  with check (
    public.current_user_role() = 'teacher'
    and (
      exists (
        select 1
        from public.class_teachers ct
        where ct.class_id = timetable_slots.class_id
          and ct.teacher_id = auth.uid()
      )
      or exists (
        select 1
        from public.classes c
        where c.id = timetable_slots.class_id
          and c.teacher_id = auth.uid()
      )
    )
  );

drop policy if exists timetable_slots_student_read on public.timetable_slots;
create policy timetable_slots_student_read
  on public.timetable_slots
  for select
  to authenticated
  using (
    public.current_user_role() = 'student'
    and exists (
      select 1
      from public.class_members cm
      where cm.class_id = timetable_slots.class_id
        and cm.student_id = auth.uid()
    )
  );
