-- Migration 000015: Teacher Multi-Subject & Class Assignments (Teacher <-> Subject <-> Class)
-- 1. teacher_subjects: tracks each teacher's requested/approved subjects
-- 2. teacher_class_subjects: explicit Teacher <-> Subject <-> Class many-to-many assignments
-- 3. Syncs with class_teachers for backward compatibility with timetable/class RLS
-- 4. Prevents teachers from self-editing approved subjects in profiles
-- 5. Enforces Teacher <-> Subject <-> Class authorization on Devoir & Test in DB

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_subjects (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (teacher_id, subject)
);

create index if not exists idx_teacher_subjects_teacher on public.teacher_subjects (teacher_id);

create table if not exists public.teacher_class_subjects (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject text not null,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (teacher_id, class_id, subject)
);

create index if not exists idx_teacher_class_subjects_teacher on public.teacher_class_subjects (teacher_id);
create index if not exists idx_teacher_class_subjects_class on public.teacher_class_subjects (class_id);

-- ---------------------------------------------------------------------------
-- 2. Validation & sync triggers
-- ---------------------------------------------------------------------------
create or replace function public.validate_teacher_class_subject()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
begin
  select role into v_role from public.profiles where id = new.teacher_id;
  if v_role is distinct from 'teacher' then
    raise exception 'Only teacher accounts can be assigned to a class and subject.';
  end if;

  if new.assigned_by is null and auth.uid() is not null then
    new.assigned_by := auth.uid();
  end if;

  return new;
end;
$$;

revoke all on function public.validate_teacher_class_subject() from public, anon, authenticated;

drop trigger if exists trg_teacher_class_subjects_validate on public.teacher_class_subjects;
create trigger trg_teacher_class_subjects_validate
  before insert or update on public.teacher_class_subjects
  for each row execute function public.validate_teacher_class_subject();

create or replace function public.sync_class_teachers_from_subject_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    insert into public.class_teachers (class_id, teacher_id)
    values (new.class_id, new.teacher_id)
    on conflict (class_id, teacher_id) do nothing;

    insert into public.teacher_subjects (teacher_id, subject, status, approved_by, approved_at)
    values (new.teacher_id, new.subject, 'approved', coalesce(new.assigned_by, auth.uid()), now())
    on conflict (teacher_id, subject) do update
      set status = 'approved',
          approved_by = coalesce(excluded.approved_by, public.teacher_subjects.approved_by),
          approved_at = coalesce(public.teacher_subjects.approved_at, now());
    return new;
  elsif tg_op = 'DELETE' then
    if not exists (
      select 1
      from public.teacher_class_subjects tcs
      where tcs.class_id = old.class_id
        and tcs.teacher_id = old.teacher_id
    ) then
      delete from public.class_teachers
      where class_id = old.class_id
        and teacher_id = old.teacher_id;
    end if;
    return old;
  end if;
  return null;
end;
$$;

revoke all on function public.sync_class_teachers_from_subject_assignment() from public, anon, authenticated;

drop trigger if exists trg_sync_class_teachers_on_tcs on public.teacher_class_subjects;
create trigger trg_sync_class_teachers_on_tcs
  after insert or update or delete on public.teacher_class_subjects
  for each row execute function public.sync_class_teachers_from_subject_assignment();

-- ---------------------------------------------------------------------------
-- 3. Backfill existing teachers and class assignments
-- ---------------------------------------------------------------------------
insert into public.teacher_subjects (teacher_id, subject, status, approved_by, approved_at)
select
  p.id,
  trim(p.subject),
  case when p.account_status = 'approved' then 'approved' else 'pending' end,
  p.approved_by,
  p.approved_at
from public.profiles p
where p.role = 'teacher'
  and p.subject is not null
  and trim(p.subject) <> ''
on conflict (teacher_id, subject) do nothing;

insert into public.teacher_class_subjects (teacher_id, class_id, subject)
select
  ct.teacher_id,
  ct.class_id,
  coalesce(nullif(trim(p.subject), ''), nullif(trim(c.subject), ''), 'Algorithmique')
from public.class_teachers ct
join public.profiles p on p.id = ct.teacher_id
join public.classes c on c.id = ct.class_id
where p.role = 'teacher'
on conflict (teacher_id, class_id, subject) do nothing;

-- ---------------------------------------------------------------------------
-- 4. RLS on teacher_subjects and teacher_class_subjects
-- ---------------------------------------------------------------------------
alter table public.teacher_subjects enable row level security;
revoke all on public.teacher_subjects from anon;

drop policy if exists teacher_subjects_admin_all on public.teacher_subjects;
create policy teacher_subjects_admin_all
  on public.teacher_subjects
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists teacher_subjects_teacher_read_own on public.teacher_subjects;
create policy teacher_subjects_teacher_read_own
  on public.teacher_subjects
  for select
  to authenticated
  using (teacher_id = (select auth.uid()));

alter table public.teacher_class_subjects enable row level security;
revoke all on public.teacher_class_subjects from anon;

drop policy if exists teacher_class_subjects_admin_all on public.teacher_class_subjects;
create policy teacher_class_subjects_admin_all
  on public.teacher_class_subjects
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists teacher_class_subjects_teacher_read_own on public.teacher_class_subjects;
create policy teacher_class_subjects_teacher_read_own
  on public.teacher_class_subjects
  for select
  to authenticated
  using (public.is_approved_teacher() and teacher_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. Protect profiles.subject from teacher self-modification & support multi-subject signup
-- ---------------------------------------------------------------------------
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trusted_points boolean := coalesce(current_setting('quizarena.trusted_points_update', true), '') = 'true';
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: role cannot be modified.';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Forbidden: account status cannot be modified.';
    end if;
    if old.role = 'teacher' and new.subject is distinct from old.subject then
      raise exception 'Forbidden: approved subjects are managed by an administrator.';
    end if;
    if new.total_earned_points is distinct from old.total_earned_points and not v_trusted_points then
      raise exception 'Forbidden: earned points are managed server-side.';
    end if;
    if new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at then
      raise exception 'Forbidden: approval metadata cannot be modified.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_profile_privilege_escalation() from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text := lower(coalesce(new.raw_user_meta_data ->> 'role', 'student'));
  resolved_role public.user_role;
  resolved_status public.account_status;
  resolved_name text;
  primary_subject text;
  subj_item text;
begin
  if requested_role = 'teacher' then
    resolved_role := 'teacher';
    resolved_status := 'pending';
  else
    resolved_role := 'student';
    resolved_status := 'approved';
  end if;

  resolved_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if resolved_name is null then
    resolved_name := split_part(coalesce(new.email, 'utilisateur'), '@', 1);
  end if;

  if resolved_role = 'teacher' then
    primary_subject := nullif(trim(coalesce(new.raw_user_meta_data ->> 'subject', '')), '');
    if primary_subject is null and jsonb_typeof(new.raw_user_meta_data -> 'subjects') = 'array' then
      select nullif(trim(elem), '')
      into primary_subject
      from jsonb_array_elements_text(new.raw_user_meta_data -> 'subjects') as elem
      where trim(elem) <> ''
      limit 1;
    end if;
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    role,
    account_status,
    subject,
    grade_level
  ) values (
    new.id,
    lower(coalesce(new.email, '')),
    resolved_name,
    resolved_role,
    resolved_status,
    case when resolved_role = 'teacher' then primary_subject else null end,
    case when resolved_role = 'student' then nullif(trim(coalesce(new.raw_user_meta_data ->> 'grade_level', '')), '') else null end
  )
  on conflict (id) do nothing;

  if resolved_role = 'teacher' then
    if jsonb_typeof(new.raw_user_meta_data -> 'subjects') = 'array' then
      for subj_item in
        select distinct nullif(trim(elem), '')
        from jsonb_array_elements_text(new.raw_user_meta_data -> 'subjects') as elem
        where trim(elem) <> ''
      loop
        insert into public.teacher_subjects (teacher_id, subject, status)
        values (new.id, subj_item, 'pending')
        on conflict (teacher_id, subject) do nothing;
      end loop;
    elsif primary_subject is not null then
      insert into public.teacher_subjects (teacher_id, subject, status)
      values (new.id, primary_subject, 'pending')
      on conflict (teacher_id, subject) do nothing;
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.review_teacher_account(p_teacher_id uuid, p_decision account_status)
returns profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: admin access required.';
  end if;

  if p_decision not in ('approved', 'rejected', 'suspended', 'pending') then
    raise exception 'Invalid account status decision.';
  end if;

  select * into v_profile from public.profiles where id = p_teacher_id;
  if v_profile.id is null or v_profile.role <> 'teacher' then
    raise exception 'Teacher profile not found.';
  end if;

  update public.profiles
     set account_status = p_decision,
         approved_by = auth.uid(),
         approved_at = case when p_decision = 'approved' then now() else approved_at end
   where id = p_teacher_id
   returning * into v_profile;

  if p_decision = 'approved' then
    update public.teacher_subjects
       set status = 'approved',
           approved_by = auth.uid(),
           approved_at = coalesce(approved_at, now())
     where teacher_id = p_teacher_id
       and status = 'pending';
  end if;

  return v_profile;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Enforce Teacher <-> Subject <-> Class authorization on Devoir & Test
-- ---------------------------------------------------------------------------
create or replace function public.is_teacher_assigned_subject_class(
  p_teacher_id uuid,
  p_subject text,
  p_class_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teacher_class_subjects tcs
    where tcs.teacher_id = p_teacher_id
      and tcs.class_id = p_class_id
      and lower(trim(tcs.subject)) = lower(trim(p_subject))
  );
$$;

revoke all on function public.is_teacher_assigned_subject_class(uuid, text, uuid) from public, anon;
grant execute on function public.is_teacher_assigned_subject_class(uuid, text, uuid) to authenticated;

create or replace function public.is_teacher_approved_for_subject(
  p_teacher_id uuid,
  p_subject text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teacher_subjects ts
    where ts.teacher_id = p_teacher_id
      and ts.status = 'approved'
      and lower(trim(ts.subject)) = lower(trim(p_subject))
  )
  or exists (
    select 1
    from public.teacher_class_subjects tcs
    where tcs.teacher_id = p_teacher_id
      and lower(trim(tcs.subject)) = lower(trim(p_subject))
  );
$$;

revoke all on function public.is_teacher_approved_for_subject(uuid, text) from public, anon;
grant execute on function public.is_teacher_approved_for_subject(uuid, text) to authenticated;

create or replace function public.validate_quiz_teacher_authorization(
  p_quiz_id uuid,
  p_class_ids uuid[],
  p_student_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz public.quizzes;
  v_cid uuid;
begin
  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if v_quiz.id is null then
    return;
  end if;

  -- Preserve Révision behavior untouched
  if v_quiz.assessment_type = 'revision' then
    return;
  end if;

  if not public.is_teacher_approved_for_subject(v_quiz.teacher_id, v_quiz.subject) then
    raise exception 'Autorisation refusée : la matière « % » n’est pas validée pour votre compte.', v_quiz.subject;
  end if;

  foreach v_cid in array coalesce(p_class_ids, array[]::uuid[])
  loop
    if not public.is_teacher_assigned_subject_class(v_quiz.teacher_id, v_quiz.subject, v_cid) then
      raise exception 'Autorisation refusée : vous n’êtes pas affecté à la matière « % » pour ce groupe.', v_quiz.subject;
    end if;
  end loop;
end;
$$;

revoke all on function public.validate_quiz_teacher_authorization(uuid, uuid[], uuid[]) from public, anon, authenticated;

-- Hook authorization into validate_quiz_schedule_conflicts so BOTH RPC and direct triggers enforce it
create or replace function public.validate_quiz_schedule_conflicts(
  p_quiz_id uuid,
  p_class_ids uuid[],
  p_student_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz public.quizzes;
  v_start timestamptz;
  v_end timestamptz;
  v_class_ids uuid[] := coalesce(p_class_ids, array[]::uuid[]);
  v_student_ids uuid[] := coalesce(p_student_ids, array[]::uuid[]);
  v_target_students uuid[];
  v_conflict_title text;
  v_conflict_type public.assessment_type;
  v_slot_subject text;
  v_slot_start text;
  v_slot_end text;
  v_slot_class_name text;
  v_start_utc timestamp;
  v_end_utc timestamp;
  v_start_dow integer;
  v_end_dow integer;
  v_start_hhmm text;
  v_end_hhmm text;
begin
  select * into v_quiz
  from public.quizzes
  where id = p_quiz_id;

  if v_quiz.id is null then
    return;
  end if;

  if v_quiz.assessment_type = 'revision' or v_quiz.status = 'archived' then
    return;
  end if;

  -- Enforce Teacher <-> Subject <-> Class authorization on Devoir & Test
  perform public.validate_quiz_teacher_authorization(p_quiz_id, v_class_ids, v_student_ids);

  perform pg_advisory_xact_lock(hashtext('quizarena_schedule_lock'));

  select iv.start_at, iv.end_at
  into v_start, v_end
  from public.quiz_scheduled_interval(v_quiz) iv;

  if v_start is null or v_end is null or v_end <= v_start then
    return;
  end if;

  select coalesce(array_agg(distinct s_id), array[]::uuid[])
  into v_target_students
  from (
    select unnest(v_student_ids) as s_id
    union
    select cm.student_id as s_id
    from public.class_members cm
    where cm.class_id = any(v_class_ids)
  ) t;

  if cardinality(v_class_ids) = 0 and cardinality(v_target_students) = 0 then
    return;
  end if;

  select q.title, q.assessment_type
  into v_conflict_title, v_conflict_type
  from public.quizzes q
  cross join lateral public.quiz_scheduled_interval(q) other_iv
  where q.id <> p_quiz_id
    and v_start < other_iv.end_at
    and v_end > other_iv.start_at
    and exists (
      select 1
      from public.quiz_assignments qa
      where qa.quiz_id = q.id
        and (
          (qa.class_id is not null and qa.class_id = any(v_class_ids))
          or (qa.student_id is not null and qa.student_id = any(v_target_students))
          or (
            qa.class_id is not null
            and exists (
              select 1
              from public.class_members cm_other
              where cm_other.class_id = qa.class_id
                and cm_other.student_id = any(v_target_students)
            )
          )
        )
    )
  limit 1;

  if v_conflict_title is not null then
    raise exception 'Conflit d’horaire avec le % « % » : au moins un groupe ou un élève ciblé est déjà programmé sur ce créneau.',
      case when v_conflict_type = 'test' then 'Test' else 'Devoir' end,
      v_conflict_title;
  end if;

  v_start_utc := v_start at time zone 'UTC';
  v_end_utc := v_end at time zone 'UTC';
  v_start_dow := extract(dow from v_start_utc)::integer + 1;
  v_end_dow := extract(dow from v_end_utc)::integer + 1;
  v_start_hhmm := to_char(v_start_utc, 'HH24:MI');
  v_end_hhmm := to_char(v_end_utc, 'HH24:MI');

  select ts.subject, ts.start_time, ts.end_time, c.name
  into v_slot_subject, v_slot_start, v_slot_end, v_slot_class_name
  from public.timetable_slots ts
  join public.classes c on c.id = ts.class_id
  where not (ts.class_id = any(v_class_ids) and ts.slot_type = v_quiz.assessment_type::text)
    and (
      ts.class_id = any(v_class_ids)
      or exists (
        select 1
        from public.class_members cm_slot
        where cm_slot.class_id = ts.class_id
          and cm_slot.student_id = any(v_target_students)
      )
    )
    and (
      (
        v_start_utc::date = v_end_utc::date
        and ts.day_of_week = v_start_dow
        and ts.start_time < v_end_hhmm
        and ts.end_time > v_start_hhmm
      )
      or (
        v_start_utc::date <> v_end_utc::date
        and (
          (ts.day_of_week = v_start_dow and ts.end_time > v_start_hhmm)
          or (ts.day_of_week = v_end_dow and ts.start_time < v_end_hhmm)
        )
      )
    )
  limit 1;

  if v_slot_subject is not null then
    raise exception 'Conflit d’horaire avec le créneau « % » du groupe % (%–%) : au moins un élève ciblé est déjà occupé sur cette plage.',
      v_slot_subject, v_slot_class_name, v_slot_start, v_slot_end;
  end if;
end;
$$;

-- Also enforce teacher subject authorization on quizzes INSERT/UPDATE for Devoir & Test
create or replace function public.trg_fn_quizzes_subject_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() and new.assessment_type in ('devoir', 'test') then
    if not public.is_teacher_approved_for_subject(new.teacher_id, new.subject) then
      raise exception 'Autorisation refusée : la matière « % » n’est pas validée pour votre compte.', new.subject;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.trg_fn_quizzes_subject_auth() from public, anon, authenticated;

drop trigger if exists trg_quizzes_subject_auth on public.quizzes;
create trigger trg_quizzes_subject_auth
  before insert or update of subject, assessment_type on public.quizzes
  for each row execute function public.trg_fn_quizzes_subject_auth();

-- Also trigger validation if subject changes on a quiz that already has assignments
create or replace function public.trg_fn_quizzes_conflict()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (
    new.scheduled_start_at is distinct from old.scheduled_start_at
    or new.available_from is distinct from old.available_from
    or new.deadline_at is distinct from old.deadline_at
    or new.duration_seconds is distinct from old.duration_seconds
    or new.assessment_type is distinct from old.assessment_type
    or new.status is distinct from old.status
    or new.subject is distinct from old.subject
  ) then
    perform public.validate_quiz_schedule_conflicts_for_quiz(new.id);
  end if;
  return new;
end;
$$;
