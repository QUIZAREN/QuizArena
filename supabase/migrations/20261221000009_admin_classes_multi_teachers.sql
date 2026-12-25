-- =============================================================================
-- QuizArena — Admin-Only Classes & Groups + Multi-Teacher Assignments
-- PostgreSQL / Supabase Migration 000009
-- =============================================================================
-- Rules:
--   1. Only Admin can create, edit, delete classes/groups, manage student
--      memberships, and assign/unassign one or multiple teachers per group.
--   2. Teachers have read-only access to the classes/groups assigned to them
--      (via class_teachers or legacy classes.teacher_id) so they can target
--      Devoir/Test assignments and filter leaderboards.
--   3. Preserves existing classes, class_members, and quiz_assignments FKs.
-- =============================================================================

-- 1. Allow classes without a single owning teacher & drop (teacher_id, name) uniqueness
alter table public.classes
  alter column teacher_id drop not null;

alter table public.classes
  drop constraint if exists classes_teacher_id_name_key;

-- 2. Join table for multi-teacher group assignments
create table if not exists public.class_teachers (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique (class_id, teacher_id)
);

create index if not exists idx_class_teachers_class on public.class_teachers (class_id);
create index if not exists idx_class_teachers_teacher on public.class_teachers (teacher_id);

-- Backfill existing class.teacher_id assignments into class_teachers
insert into public.class_teachers (class_id, teacher_id)
select c.id, c.teacher_id
from public.classes c
where c.teacher_id is not null
on conflict (class_id, teacher_id) do nothing;

-- Ensure only teacher accounts can be assigned to class_teachers
create or replace function public.validate_class_teacher_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_role public.user_role;
begin
  select role into target_role from public.profiles where id = new.teacher_id;
  if target_role is distinct from 'teacher' then
    raise exception 'Only teacher accounts can be assigned to a class.';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_class_teacher_role() from public, anon, authenticated;

drop trigger if exists trg_class_teachers_validate_role on public.class_teachers;
create trigger trg_class_teachers_validate_role
  before insert or update on public.class_teachers
  for each row execute function public.validate_class_teacher_role();

-- 3. RLS on class_teachers + helper functions
alter table public.class_teachers enable row level security;
revoke all on public.class_teachers from anon;

create or replace function public.is_teacher_of_class(
  p_teacher_id uuid,
  p_class_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.class_teachers ct
    where ct.class_id = p_class_id
      and ct.teacher_id = p_teacher_id
  )
  or exists (
    select 1 from public.classes c
    where c.id = p_class_id
      and c.teacher_id = p_teacher_id
  );
$$;

revoke all on function public.is_teacher_of_class(uuid, uuid) from public, anon;
grant execute on function public.is_teacher_of_class(uuid, uuid) to authenticated;

create or replace function public.is_teacher_of_student(
  p_teacher_id uuid,
  p_student_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.class_members cm
    where cm.student_id = p_student_id
      and public.is_teacher_of_class(p_teacher_id, cm.class_id)
  )
  or exists (
    select 1
    from public.quizzes q
    join public.attempts a on a.quiz_id = q.id
    where q.teacher_id = p_teacher_id
      and a.student_id = p_student_id
  )
  or exists (
    select 1
    from public.quizzes q
    join public.quiz_assignments qa on qa.quiz_id = q.id
    where q.teacher_id = p_teacher_id
      and qa.student_id = p_student_id
  );
$$;

-- 4. Update classes policies: Admin full control; teachers read assigned only; students read member only
drop policy if exists "classes_teacher_all" on public.classes;
drop policy if exists "classes_admin_read" on public.classes;
drop policy if exists "classes_admin_all" on public.classes;
drop policy if exists "classes_teacher_read_assigned" on public.classes;

create policy "classes_admin_all"
  on public.classes for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "classes_teacher_read_assigned"
  on public.classes for select
  to authenticated
  using (
    public.is_approved_teacher()
    and public.is_teacher_of_class((select auth.uid()), id)
  );

-- 5. Update class_members policies: Admin full control; teachers read assigned only; students read own
drop policy if exists "class_members_teacher_all" on public.class_members;
drop policy if exists "class_members_admin_read" on public.class_members;
drop policy if exists "class_members_admin_all" on public.class_members;
drop policy if exists "class_members_teacher_read_assigned" on public.class_members;

create policy "class_members_admin_all"
  on public.class_members for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "class_members_teacher_read_assigned"
  on public.class_members for select
  to authenticated
  using (
    public.is_approved_teacher()
    and public.is_teacher_of_class((select auth.uid()), class_id)
  );

-- 6. Policies on class_teachers: Admin full control; teachers read own assignments
drop policy if exists "class_teachers_admin_all" on public.class_teachers;
drop policy if exists "class_teachers_teacher_read_own" on public.class_teachers;

create policy "class_teachers_admin_all"
  on public.class_teachers for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "class_teachers_teacher_read_own"
  on public.class_teachers for select
  to authenticated
  using (public.is_approved_teacher() and teacher_id = (select auth.uid()));

-- 7. Update get_leaderboard so teachers assigned via class_teachers can filter by class
create or replace function public.get_leaderboard(p_class_id uuid default null)
returns table (
  rank integer,
  student_id uuid,
  full_name text,
  total_earned_points integer,
  level integer,
  average_score integer,
  submitted_count integer,
  is_current_user boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role := public.current_user_role();
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  if v_role = 'teacher' and not public.is_approved_teacher() then
    raise exception 'Forbidden: approved teacher access required.';
  end if;

  return query
    with scoped_students as (
      select distinct p.id, p.full_name, p.total_earned_points
      from public.profiles p
      where p.role = 'student'
        and p.account_status = 'approved'
        and (
          (
            v_role = 'admin'
            and (p_class_id is null or public.is_student_in_class(p_class_id, p.id))
          )
          or (
            v_role = 'teacher'
            and (
              (p_class_id is not null and exists (
                select 1 from public.class_members cm
                where cm.class_id = p_class_id
                  and cm.student_id = p.id
                  and public.is_teacher_of_class(v_uid, p_class_id)
              ))
              or (p_class_id is null and public.is_teacher_of_student(v_uid, p.id))
            )
          )
          or (
            v_role = 'student'
            and (
              p.id = v_uid
              or exists (
                select 1
                from public.class_members cm_me
                join public.class_members cm_other on cm_other.class_id = cm_me.class_id
                where cm_me.student_id = v_uid
                  and cm_other.student_id = p.id
                  and (p_class_id is null or cm_me.class_id = p_class_id)
              )
            )
          )
        )
    ),
    stats as (
      select
        s.id,
        s.full_name,
        s.total_earned_points,
        coalesce(round(avg(a.score_percent))::integer, 0) as avg_score,
        count(a.id)::integer as sub_count
      from scoped_students s
      left join public.attempts a
        on a.student_id = s.id
       and a.status = 'submitted'
       and (
         v_role = 'admin'
         or v_role = 'student'
         or exists (
           select 1 from public.quizzes q
           where q.id = a.quiz_id and q.teacher_id = v_uid
         )
       )
      group by s.id, s.full_name, s.total_earned_points
    )
    select
      row_number() over (order by st.total_earned_points desc, st.avg_score desc, st.full_name asc)::integer as rank,
      st.id as student_id,
      st.full_name,
      st.total_earned_points,
      (floor(st.total_earned_points / 100.0)::integer + 1) as level,
      st.avg_score as average_score,
      st.sub_count as submitted_count,
      (st.id = v_uid) as is_current_user
    from stats st
    order by rank asc;
end;
$$;

revoke all on function public.get_leaderboard(uuid) from public, anon;
grant execute on function public.get_leaderboard(uuid) to authenticated;
