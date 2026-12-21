-- =============================================================================
-- QuizArena — SmartGuard Global Per-Attempt Penalty & Invalidation Status
-- PostgreSQL / Supabase Migration 000007
-- =============================================================================
-- Rules (global progressive count per attempt on Devoir & Test; Révision unchanged):
--   - 1st violation during the attempt: active question's answer penalized (0 pts).
--   - 2nd+ violation during the same attempt (even on a different question):
--     active question's answer marked 'invalidated' ("Invalide – Suspicion de fraude",
--     0 pts) and attempt flagged with has_fraud_suspicion = true.
--   - Further violations continue to be recorded and remain visible to the teacher.
-- =============================================================================

alter table public.smartguard_events
  add column if not exists question_id uuid references public.questions (id) on delete set null;

create index if not exists idx_smartguard_events_attempt_question
  on public.smartguard_events (attempt_id, question_id)
  where question_id is not null;

alter table public.attempt_answers
  add column if not exists smartguard_violation_count integer not null default 0 check (smartguard_violation_count >= 0),
  add column if not exists smartguard_status text not null default 'valid' check (smartguard_status in ('valid', 'penalized', 'invalidated')),
  add column if not exists smartguard_reason text;

alter table public.attempts
  add column if not exists smartguard_violation_count integer not null default 0 check (smartguard_violation_count >= 0),
  add column if not exists smartguard_penalized_count integer not null default 0 check (smartguard_penalized_count >= 0),
  add column if not exists smartguard_invalidated_count integer not null default 0 check (smartguard_invalidated_count >= 0),
  add column if not exists has_fraud_suspicion boolean not null default false;

-- Helper: map SmartGuard event type to French reason label
create or replace function public.smartguard_event_label(p_event public.smartguard_event_type)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_event
    when 'clipboard_copy' then 'Tentative de copie bloquée'
    when 'clipboard_paste' then 'Tentative de collage bloquée'
    when 'clipboard_cut' then 'Tentative de couper bloquée'
    when 'context_menu' then 'Menu contextuel bloqué'
    when 'restricted_shortcut' then 'Raccourci restreint bloqué'
    when 'tab_hidden' then 'L’onglet du quiz a été masqué'
    when 'window_blur' then 'La fenêtre du quiz a perdu le focus'
    when 'fullscreen_exit' then 'Le mode plein écran a été quitté'
  end;
$$;

-- Drop the previous 7-argument overload so PostgREST never hits ambiguous RPC resolution
drop function if exists public.record_smartguard_event(
  uuid,
  text,
  public.smartguard_event_type,
  public.smartguard_category,
  public.smartguard_outcome,
  public.smartguard_stage,
  integer
);

-- Update record_smartguard_event to track violations globally per attempt
create or replace function public.record_smartguard_event(
  p_attempt_id uuid,
  p_client_event_id text,
  p_event_type public.smartguard_event_type,
  p_category public.smartguard_category,
  p_outcome public.smartguard_outcome,
  p_quiz_stage public.smartguard_stage,
  p_elapsed_quiz_seconds integer,
  p_question_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
  v_inserted_id uuid;
  v_label text;
  v_attempt_violation_number integer;
  v_answer_status text;
begin
  if not public.is_student() then
    raise exception 'Forbidden: student access required.';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
    and student_id = auth.uid()
  for update;

  if v_attempt.id is null then
    raise exception 'Attempt not found.';
  end if;

  if v_attempt.status <> 'in_progress' then
    return false;
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;
  if v_quiz.assessment_type = 'revision' then
    return false;
  end if;

  if p_question_id is not null and not (p_question_id = any(v_attempt.question_order)) then
    raise exception 'Question does not belong to this attempt.';
  end if;

  insert into public.smartguard_events (
    attempt_id,
    question_id,
    client_event_id,
    event_type,
    category,
    outcome,
    quiz_stage,
    elapsed_quiz_seconds
  ) values (
    v_attempt.id,
    p_question_id,
    p_client_event_id,
    p_event_type,
    p_category,
    p_outcome,
    p_quiz_stage,
    greatest(0, p_elapsed_quiz_seconds)
  )
  on conflict (attempt_id, client_event_id) do nothing
  returning id into v_inserted_id;

  -- Idempotent duplicate: do not double-count or double-penalize
  if v_inserted_id is null then
    return true;
  end if;

  -- Increment global attempt violation counter
  update public.attempts
     set smartguard_violation_count = smartguard_violation_count + 1
   where id = v_attempt.id
   returning smartguard_violation_count into v_attempt_violation_number;

  v_answer_status := case
    when v_attempt_violation_number >= 2 then 'invalidated'
    else 'penalized'
  end;

  if p_question_id is not null then
    v_label := public.smartguard_event_label(p_event_type);

    insert into public.attempt_answers (
      attempt_id,
      question_id,
      selected_choice_id,
      smartguard_violation_count,
      smartguard_status,
      smartguard_reason
    ) values (
      v_attempt.id,
      p_question_id,
      null,
      1,
      v_answer_status,
      v_label
    )
    on conflict (attempt_id, question_id) do update
      set smartguard_violation_count = public.attempt_answers.smartguard_violation_count + 1,
          smartguard_status = case
            when public.attempt_answers.smartguard_status = 'invalidated' or v_attempt_violation_number >= 2
              then 'invalidated'
            else 'penalized'
          end,
          smartguard_reason = v_label;
  end if;

  update public.attempts
     set smartguard_penalized_count = (
           select count(*) from public.attempt_answers
           where attempt_id = v_attempt.id and smartguard_status = 'penalized'
         ),
         smartguard_invalidated_count = (
           select count(*) from public.attempt_answers
           where attempt_id = v_attempt.id and smartguard_status = 'invalidated'
         ),
         has_fraud_suspicion = (
           v_attempt_violation_number >= 2
           or exists (
             select 1 from public.attempt_answers
             where attempt_id = v_attempt.id and smartguard_status = 'invalidated'
           )
         )
   where id = v_attempt.id;

  return true;
end;
$$;

revoke all on function public.record_smartguard_event(
  uuid,
  text,
  public.smartguard_event_type,
  public.smartguard_category,
  public.smartguard_outcome,
  public.smartguard_stage,
  integer,
  uuid
) from public, anon;

grant execute on function public.record_smartguard_event(
  uuid,
  text,
  public.smartguard_event_type,
  public.smartguard_category,
  public.smartguard_outcome,
  public.smartguard_stage,
  integer,
  uuid
) to authenticated;

-- Update grade_attempt_internal so penalized/invalidated answers always score 0
create or replace function public.grade_attempt_internal(p_attempt_id uuid)
returns public.attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
  v_now timestamptz := now();
  v_total_points integer := 0;
  v_earned_points integer := 0;
  v_correct integer := 0;
  v_incorrect integer := 0;
  v_unanswered integer := 0;
  v_penalized integer := 0;
  v_invalidated integer := 0;
  v_score integer := 0;
  v_elapsed integer := 0;
  v_qq record;
  v_ans record;
  v_choice_correct boolean;
begin
  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if v_attempt.id is null then
    raise exception 'Attempt not found.';
  end if;
  if v_attempt.status = 'submitted' then
    return v_attempt;
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  for v_qq in
    select qq.question_id, qq.points
    from public.quiz_questions qq
    where qq.quiz_id = v_attempt.quiz_id
  loop
    v_total_points := v_total_points + v_qq.points;

    select * into v_ans
    from public.attempt_answers aa
    where aa.attempt_id = v_attempt.id
      and aa.question_id = v_qq.question_id;

    if v_ans.id is not null and v_ans.smartguard_status in ('penalized', 'invalidated') then
      if v_ans.smartguard_status = 'penalized' then
        v_penalized := v_penalized + 1;
      else
        v_invalidated := v_invalidated + 1;
      end if;

      if v_ans.selected_choice_id is null then
        v_unanswered := v_unanswered + 1;
      else
        v_incorrect := v_incorrect + 1;
      end if;

      update public.attempt_answers
         set is_correct = false,
             earned_points = 0
       where id = v_ans.id;
    elsif v_ans.id is null or v_ans.selected_choice_id is null then
      v_unanswered := v_unanswered + 1;
      if v_ans.id is not null then
        update public.attempt_answers
           set is_correct = false,
               earned_points = 0
         where id = v_ans.id;
      end if;
    else
      select c.is_correct into v_choice_correct
      from public.question_choices c
      where c.id = v_ans.selected_choice_id
        and c.question_id = v_qq.question_id;

      if coalesce(v_choice_correct, false) then
        v_correct := v_correct + 1;
        v_earned_points := v_earned_points + v_qq.points;
        update public.attempt_answers
           set is_correct = true,
               earned_points = v_qq.points
         where id = v_ans.id;
      else
        v_incorrect := v_incorrect + 1;
        update public.attempt_answers
           set is_correct = false,
               earned_points = 0
         where id = v_ans.id;
      end if;
    end if;
  end loop;

  if v_total_points > 0 then
    v_score := round((v_earned_points::numeric / v_total_points::numeric) * 100)::integer;
  else
    v_score := 0;
  end if;

  if v_quiz.assessment_type = 'test' and v_quiz.scheduled_start_at is not null then
    v_elapsed := greatest(
      0,
      least(
        array_length(v_attempt.question_order, 1) * v_quiz.question_duration_seconds,
        floor(extract(epoch from (v_now - (v_quiz.scheduled_start_at + make_interval(secs => v_quiz.countdown_seconds)))))::integer
      )
    );
  else
    v_elapsed := greatest(0, floor(extract(epoch from (v_now - v_attempt.started_at)))::integer);
  end if;

  update public.attempts
     set status = 'submitted',
         submitted_at = v_now,
         correct_count = v_correct,
         incorrect_count = v_incorrect,
         unanswered_count = v_unanswered,
         earned_points = v_earned_points,
         total_points = v_total_points,
         score_percent = v_score,
         duration_elapsed_seconds = coalesce(v_elapsed, 0),
         smartguard_penalized_count = v_penalized,
         smartguard_invalidated_count = v_invalidated,
         has_fraud_suspicion = (v_invalidated > 0 or v_attempt.smartguard_violation_count >= 2)
   where id = v_attempt.id
   returning * into v_attempt;

  perform public.recompute_student_points(v_attempt.student_id);

  return v_attempt;
end;
$$;

revoke all on function public.grade_attempt_internal(uuid) from public, anon, authenticated;

-- Update get_attempt_correction to include global attempt violation count & all events
create or replace function public.get_attempt_correction(p_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
  v_items jsonb;
  v_all_events jsonb;
begin
  select * into v_attempt from public.attempts where id = p_attempt_id;
  if v_attempt.id is null then
    raise exception 'Attempt not found.';
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  if not (
    (public.is_student() and v_attempt.student_id = auth.uid())
    or (public.is_approved_teacher() and v_quiz.teacher_id = auth.uid())
    or public.is_admin()
  ) then
    raise exception 'Forbidden: cannot access this attempt correction.';
  end if;

  if v_attempt.status <> 'submitted' then
    return jsonb_build_object('allowed', false, 'reason', 'attempt_not_submitted', 'items', '[]'::jsonb);
  end if;

  if v_attempt.student_id = auth.uid() and not v_quiz.show_correction then
    return jsonb_build_object('allowed', false, 'reason', 'correction_disabled', 'items', '[]'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', se.id,
        'question_id', se.question_id,
        'event_type', se.event_type,
        'category', se.category,
        'outcome', se.outcome,
        'quiz_stage', se.quiz_stage,
        'elapsed_quiz_seconds', se.elapsed_quiz_seconds,
        'occurred_at', se.occurred_at
      ) order by se.occurred_at asc
    ),
    '[]'::jsonb
  )
    into v_all_events
  from public.smartguard_events se
  where se.attempt_id = v_attempt.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'question_id', q.id,
        'position', ord.pos - 1,
        'prompt', q.prompt,
        'explanation', q.explanation,
        'points', qq.points,
        'earned_points', coalesce(aa.earned_points, 0),
        'selected_choice_id', aa.selected_choice_id,
        'is_correct', coalesce(aa.is_correct, false),
        'is_unanswered', (aa.selected_choice_id is null),
        'smartguard_violation_count', coalesce(aa.smartguard_violation_count, 0),
        'smartguard_status', coalesce(aa.smartguard_status, 'valid'),
        'smartguard_reason', aa.smartguard_reason,
        'smartguard_events', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', se.id,
              'event_type', se.event_type,
              'category', se.category,
              'outcome', se.outcome,
              'elapsed_quiz_seconds', se.elapsed_quiz_seconds,
              'occurred_at', se.occurred_at
            ) order by se.occurred_at asc
          )
          from public.smartguard_events se
          where se.attempt_id = v_attempt.id
            and se.question_id = q.id
        ), '[]'::jsonb),
        'choices', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', c.id,
              'position', c.position,
              'label', c.label,
              'is_correct', c.is_correct
            ) order by c.position asc
          )
          from public.question_choices c
          where c.question_id = q.id
        ), '[]'::jsonb)
      ) order by ord.pos asc
    ),
    '[]'::jsonb
  )
    into v_items
  from unnest(v_attempt.question_order) with ordinality as ord(qid, pos)
  join public.questions q on q.id = ord.qid
  join public.quiz_questions qq on qq.quiz_id = v_quiz.id and qq.question_id = ord.qid
  left join public.attempt_answers aa on aa.attempt_id = v_attempt.id and aa.question_id = ord.qid;

  return jsonb_build_object(
    'allowed', true,
    'has_fraud_suspicion', v_attempt.has_fraud_suspicion,
    'smartguard_violation_count', v_attempt.smartguard_violation_count,
    'smartguard_penalized_count', v_attempt.smartguard_penalized_count,
    'smartguard_invalidated_count', v_attempt.smartguard_invalidated_count,
    'smartguard_events', v_all_events,
    'items', v_items
  );
end;
$$;

revoke all on function public.get_attempt_correction(uuid) from public, anon;
grant execute on function public.get_attempt_correction(uuid) to authenticated;
