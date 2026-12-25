-- Migration 000013:
-- 1. Clean up the 10 quiz_assignments rows on 1CS inherited from deleted obsolete groups
--    while preserving all quizzes, attempts, answers, grades, and student history visibility.
-- 2. Unify scheduling conflict checks between dated quizzes and recurring timetable_slots.
-- 3. Enforce conflict checks via unbypassable triggers on both quiz_assignments and quizzes.

-- ---------------------------------------------------------------------------
-- 1. Remove only the 10 inherited assignment rows on 1CS
-- ---------------------------------------------------------------------------
delete from public.quiz_assignments
where class_id = '4e3b0968-e5db-4496-95bf-9f2a27511fd6'
  and id in (
    'ad6c76f3-e8e7-454c-a6db-1369da8f2d63',
    '0119fb13-0e4a-42dd-b9fd-b96ff5960888',
    '2dcc109f-ba63-4400-969c-30201a692a99',
    'a07183e7-c708-473e-9614-b8217ddd2fc6',
    'c73f45f4-b30d-4863-a5d1-9c77166347de',
    'aeae5728-d6b4-4af6-b425-f30d3021d13a',
    '44021309-63cf-47dd-b08e-601cbe2eed89',
    '1a3634b9-6a1f-45a8-9774-c0a9865dc6ce',
    '6c0b75c7-566c-4b7b-b7a1-ca2020a94181',
    'e0bca117-164e-4084-a193-060b43171c17'
  );

-- Allow students to read quiz metadata (title/subject) for their own historical attempts
-- without exposing unassigned quizzes in list_student_quizzes.
drop policy if exists quizzes_student_read_attempted on public.quizzes;
create policy quizzes_student_read_attempted
  on public.quizzes
  for select
  to authenticated
  using (
    public.is_student()
    and exists (
      select 1
      from public.attempts a
      where a.quiz_id = quizzes.id
        and a.student_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Shared SQL conflict validation across quizzes & timetable_slots
-- ---------------------------------------------------------------------------
create or replace function public.quiz_scheduled_interval(p_quiz public.quizzes)
returns table (start_at timestamptz, end_at timestamptz)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_quiz.status = 'archived' or p_quiz.assessment_type not in ('test', 'devoir') then
    return;
  end if;

  if p_quiz.assessment_type = 'test' and p_quiz.scheduled_start_at is not null then
    v_start := p_quiz.scheduled_start_at;
    v_end := v_start + make_interval(secs => greatest(60, coalesce(p_quiz.duration_seconds, 1500)));
  elsif p_quiz.assessment_type = 'devoir' and p_quiz.available_from is not null then
    v_start := p_quiz.available_from;
    v_end := v_start + make_interval(secs => greatest(60, coalesce(p_quiz.duration_seconds, 1800)));
    if p_quiz.deadline_at is not null and p_quiz.deadline_at > v_start and p_quiz.deadline_at < v_end then
      v_end := p_quiz.deadline_at;
    end if;
  end if;

  if v_start is not null and v_end > v_start then
    start_at := v_start;
    end_at := v_end;
    return next;
  end if;
end;
$$;

revoke all on function public.quiz_scheduled_interval(public.quizzes) from public, anon, authenticated;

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

  -- Serialize concurrent writes across quizzes, quiz_assignments, and timetable_slots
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

  -- A. Check overlap against other dated Test / Devoir assessments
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

  -- B. Check overlap against recurring timetable_slots of OTHER groups sharing students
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

revoke all on function public.validate_quiz_schedule_conflicts(uuid, uuid[], uuid[]) from public, anon, authenticated;

create or replace function public.validate_quiz_schedule_conflicts_for_quiz(p_quiz_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_class_ids uuid[];
  v_student_ids uuid[];
begin
  select
    coalesce(array_agg(distinct qa.class_id) filter (where qa.class_id is not null), array[]::uuid[]),
    coalesce(array_agg(distinct qa.student_id) filter (where qa.student_id is not null), array[]::uuid[])
  into v_class_ids, v_student_ids
  from public.quiz_assignments qa
  where qa.quiz_id = p_quiz_id;

  perform public.validate_quiz_schedule_conflicts(p_quiz_id, v_class_ids, v_student_ids);
end;
$$;

revoke all on function public.validate_quiz_schedule_conflicts_for_quiz(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Unbypassable triggers on quiz_assignments and quizzes
-- ---------------------------------------------------------------------------
create or replace function public.trg_fn_quiz_assignments_conflict()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.validate_quiz_schedule_conflicts_for_quiz(new.quiz_id);
  return new;
end;
$$;

revoke all on function public.trg_fn_quiz_assignments_conflict() from public, anon, authenticated;

drop trigger if exists trg_quiz_assignments_no_conflict on public.quiz_assignments;
create trigger trg_quiz_assignments_no_conflict
  after insert or update on public.quiz_assignments
  for each row execute function public.trg_fn_quiz_assignments_conflict();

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
  ) then
    perform public.validate_quiz_schedule_conflicts_for_quiz(new.id);
  end if;
  return new;
end;
$$;

revoke all on function public.trg_fn_quizzes_conflict() from public, anon, authenticated;

drop trigger if exists trg_quizzes_no_conflict on public.quizzes;
create trigger trg_quizzes_no_conflict
  after update on public.quizzes
  for each row execute function public.trg_fn_quizzes_conflict();

-- ---------------------------------------------------------------------------
-- 4. Update check_and_save_quiz_assignments to use shared validator
-- ---------------------------------------------------------------------------
create or replace function public.check_and_save_quiz_assignments(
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
  v_class_ids uuid[] := coalesce(p_class_ids, array[]::uuid[]);
  v_student_ids uuid[] := coalesce(p_student_ids, array[]::uuid[]);
begin
  if not (public.is_admin() or public.is_approved_teacher()) then
    raise exception 'Forbidden: approved teacher or admin access required.';
  end if;

  select * into v_quiz
  from public.quizzes
  where id = p_quiz_id;

  if v_quiz.id is null then
    raise exception 'Quiz introuvable.';
  end if;

  if not public.is_admin() and v_quiz.teacher_id <> auth.uid() then
    raise exception 'Forbidden: you do not own this quiz.';
  end if;

  if v_quiz.assessment_type = 'revision' then
    delete from public.quiz_assignments where quiz_id = p_quiz_id;
    return;
  end if;

  perform public.validate_quiz_schedule_conflicts(p_quiz_id, v_class_ids, v_student_ids);

  delete from public.quiz_assignments where quiz_id = p_quiz_id;

  insert into public.quiz_assignments (quiz_id, student_id, class_id)
  select p_quiz_id, s_id, null
  from (select distinct unnest(v_student_ids) as s_id) s;

  insert into public.quiz_assignments (quiz_id, student_id, class_id)
  select p_quiz_id, null, c_id
  from (select distinct unnest(v_class_ids) as c_id) c;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Update enforce_timetable_slot_no_conflict to also check upcoming quizzes
-- ---------------------------------------------------------------------------
create or replace function public.enforce_timetable_slot_no_conflict()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conflict_subject text;
  v_conflict_start text;
  v_conflict_end text;
  v_same_group boolean;
  v_quiz_title text;
  v_quiz_type public.assessment_type;
begin
  perform pg_advisory_xact_lock(hashtext('quizarena_schedule_lock'));

  -- A. Check overlapping recurring timetable slots
  select
    ts.subject,
    ts.start_time,
    ts.end_time,
    (ts.class_id = new.class_id)
  into
    v_conflict_subject,
    v_conflict_start,
    v_conflict_end,
    v_same_group
  from public.timetable_slots ts
  where ts.id is distinct from new.id
    and ts.day_of_week = new.day_of_week
    and ts.start_time < new.end_time
    and ts.end_time > new.start_time
    and (
      ts.class_id = new.class_id
      or exists (
        select 1
        from public.class_members m_new
        join public.class_members m_other
          on m_other.student_id = m_new.student_id
        where m_new.class_id = new.class_id
          and m_other.class_id = ts.class_id
      )
    )
  limit 1;

  if v_conflict_subject is not null then
    if v_same_group then
      raise exception 'Conflit d’horaire : ce groupe a déjà un créneau (« % », %–%) sur cette plage horaire.',
        v_conflict_subject, v_conflict_start, v_conflict_end;
    else
      raise exception 'Conflit d’horaire : au moins un élève de ce groupe a déjà un créneau (« % », %–%) dans un autre groupe à la même heure.',
        v_conflict_subject, v_conflict_start, v_conflict_end;
    end if;
  end if;

  -- B. Check overlapping upcoming dated assessments for other groups/students sharing members
  select q.title, q.assessment_type
  into v_quiz_title, v_quiz_type
  from public.quizzes q
  cross join lateral public.quiz_scheduled_interval(q) iv
  where iv.end_at > now()
    and not (
      q.assessment_type::text = new.slot_type
      and exists (
        select 1
        from public.quiz_assignments qa_self
        where qa_self.quiz_id = q.id
          and qa_self.class_id = new.class_id
      )
    )
    and exists (
      select 1
      from public.quiz_assignments qa
      join public.class_members cm_new on cm_new.class_id = new.class_id
      where qa.quiz_id = q.id
        and (
          qa.student_id = cm_new.student_id
          or (
            qa.class_id is not null
            and exists (
              select 1
              from public.class_members cm_other
              where cm_other.class_id = qa.class_id
                and cm_other.student_id = cm_new.student_id
            )
          )
        )
    )
    and (
      (
        (iv.start_at at time zone 'UTC')::date = (iv.end_at at time zone 'UTC')::date
        and extract(dow from (iv.start_at at time zone 'UTC'))::integer + 1 = new.day_of_week
        and to_char(iv.start_at at time zone 'UTC', 'HH24:MI') < new.end_time
        and to_char(iv.end_at at time zone 'UTC', 'HH24:MI') > new.start_time
      )
      or (
        (iv.start_at at time zone 'UTC')::date <> (iv.end_at at time zone 'UTC')::date
        and (
          (
            extract(dow from (iv.start_at at time zone 'UTC'))::integer + 1 = new.day_of_week
            and to_char(iv.start_at at time zone 'UTC', 'HH24:MI') < new.end_time
          )
          or (
            extract(dow from (iv.end_at at time zone 'UTC'))::integer + 1 = new.day_of_week
            and to_char(iv.end_at at time zone 'UTC', 'HH24:MI') > new.start_time
          )
        )
      )
    )
  limit 1;

  if v_quiz_title is not null then
    raise exception 'Conflit d’horaire : au moins un élève de ce groupe a déjà un % programmé (« % ») sur cette plage.',
      case when v_quiz_type = 'test' then 'Test' else 'Devoir' end,
      v_quiz_title;
  end if;

  return new;
end;
$$;
