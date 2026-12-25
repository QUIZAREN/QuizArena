-- Migration 000012:
-- 1. Restrict timetable_slots to Test ('test') and Devoir ('devoir') only (remove Révision/'lab')
-- 2. Remove physical classroom (room) column from timetable_slots
-- 3. Enforce real scheduling conflict prevention in PostgreSQL for both timetable_slots and quizzes/quiz_assignments

-- 1. Clean up slot_type and drop physical room column
delete from public.timetable_slots where slot_type = 'lab';

alter table public.timetable_slots
  drop constraint if exists timetable_slots_slot_type_check;

update public.timetable_slots
set slot_type = case
  when slot_type = 'course' then 'test'
  when slot_type = 'exam' then 'devoir'
  when slot_type in ('test', 'devoir') then slot_type
  else 'test'
end;

alter table public.timetable_slots
  alter column slot_type set default 'test',
  add constraint timetable_slots_slot_type_check check (slot_type in ('test', 'devoir'));

alter table public.timetable_slots
  drop column if exists room;

-- 2. Conflict prevention trigger on public.timetable_slots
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
begin
  -- Serialize concurrent writes on the same day_of_week
  perform pg_advisory_xact_lock(hashtext('timetable_slot_day_' || new.day_of_week::text));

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

  return new;
end;
$$;

revoke all on function public.enforce_timetable_slot_no_conflict() from public, anon, authenticated;

drop trigger if exists trg_timetable_slots_no_conflict on public.timetable_slots;
create trigger trg_timetable_slots_no_conflict
  before insert or update on public.timetable_slots
  for each row execute function public.enforce_timetable_slot_no_conflict();

-- 3. Conflict prevention RPC for scheduled assessments (Test & Devoir)
-- Distinguishes scheduled start interval from submission deadline:
--   - Test:   [scheduled_start_at, scheduled_start_at + coalesce(duration_seconds, 1500)s]
--   - Devoir: [available_from, least(deadline_at, available_from + coalesce(duration_seconds, 1800)s)]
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
  v_start timestamptz;
  v_end timestamptz;
  v_class_ids uuid[] := coalesce(p_class_ids, array[]::uuid[]);
  v_student_ids uuid[] := coalesce(p_student_ids, array[]::uuid[]);
  v_target_students uuid[];
  v_conflict_title text;
  v_conflict_type public.assessment_type;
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

  -- Revision assessments have no recipients and no schedule
  if v_quiz.assessment_type = 'revision' then
    delete from public.quiz_assignments where quiz_id = p_quiz_id;
    return;
  end if;

  -- Serialize concurrent assignment/schedule checks across transactions
  perform pg_advisory_xact_lock(hashtext('quiz_schedule_conflict_lock'));

  if v_quiz.assessment_type = 'test' and v_quiz.scheduled_start_at is not null then
    v_start := v_quiz.scheduled_start_at;
    v_end := v_start + make_interval(secs => greatest(60, coalesce(v_quiz.duration_seconds, 1500)));
  elsif v_quiz.assessment_type = 'devoir' and v_quiz.available_from is not null then
    v_start := v_quiz.available_from;
    v_end := v_start + make_interval(secs => greatest(60, coalesce(v_quiz.duration_seconds, 1800)));
    if v_quiz.deadline_at is not null and v_quiz.deadline_at > v_start and v_quiz.deadline_at < v_end then
      v_end := v_quiz.deadline_at;
    end if;
  end if;

  if v_start is not null and v_end > v_start then
    select coalesce(array_agg(distinct s_id), array[]::uuid[])
    into v_target_students
    from (
      select unnest(v_student_ids) as s_id
      union
      select cm.student_id as s_id
      from public.class_members cm
      where cm.class_id = any(v_class_ids)
    ) t;

    select q.title, q.assessment_type
    into v_conflict_title, v_conflict_type
    from public.quizzes q
    where q.id <> p_quiz_id
      and q.status <> 'archived'
      and q.assessment_type in ('test', 'devoir')
      and (
        (
          q.assessment_type = 'test'
          and q.scheduled_start_at is not null
          and v_start < (q.scheduled_start_at + make_interval(secs => greatest(60, coalesce(q.duration_seconds, 1500))))
          and v_end > q.scheduled_start_at
        )
        or (
          q.assessment_type = 'devoir'
          and q.available_from is not null
          and v_start < (
            case
              when q.deadline_at is not null and q.deadline_at > q.available_from
                then least(q.deadline_at, q.available_from + make_interval(secs => greatest(60, coalesce(q.duration_seconds, 1800))))
              else q.available_from + make_interval(secs => greatest(60, coalesce(q.duration_seconds, 1800)))
            end
          )
          and v_end > q.available_from
        )
      )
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
  end if;

  delete from public.quiz_assignments where quiz_id = p_quiz_id;

  insert into public.quiz_assignments (quiz_id, student_id, class_id)
  select p_quiz_id, s_id, null
  from (select distinct unnest(v_student_ids) as s_id) s;

  insert into public.quiz_assignments (quiz_id, student_id, class_id)
  select p_quiz_id, null, c_id
  from (select distinct unnest(v_class_ids) as c_id) c;
end;
$$;

revoke all on function public.check_and_save_quiz_assignments(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.check_and_save_quiz_assignments(uuid, uuid[], uuid[]) to authenticated;
