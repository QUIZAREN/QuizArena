-- =============================================================================
-- QuizArena — Restrict SmartGuard Penalties & Invalidation to Behavioral Events
-- PostgreSQL / Supabase Migration 000008
-- =============================================================================
-- Rules:
--   - Preventive blocked actions (clipboard_copy, clipboard_paste, clipboard_cut,
--     context_menu, restricted_shortcut) are logged in smartguard_events for
--     technical monitoring, but MUST NOT increment attempts.smartguard_violation_count,
--     MUST NOT penalize or invalidate answers, and MUST NOT set has_fraud_suspicion.
--   - Behavioral violations (window_blur, tab_hidden, fullscreen_exit) continue
--     to trigger the progressive per-attempt warning, 0-point penalty (1st), and
--     invalidation ("Invalide – Suspicion de fraude", 2nd+).
--   - Révision remains unaffected. Existing historical records are untouched.
-- =============================================================================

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
  v_is_behavioral boolean;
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

  -- Classify authoritatively on the server from p_event_type
  v_is_behavioral := p_event_type in ('window_blur', 'tab_hidden', 'fullscreen_exit');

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
    case when v_is_behavioral then 'behavioral'::public.smartguard_category else 'preventive'::public.smartguard_category end,
    case when v_is_behavioral then 'detected'::public.smartguard_outcome else 'blocked'::public.smartguard_outcome end,
    p_quiz_stage,
    greatest(0, p_elapsed_quiz_seconds)
  )
  on conflict (attempt_id, client_event_id) do nothing
  returning id into v_inserted_id;

  -- Idempotent duplicate or preventive blocked action: never increment violations or penalize
  if v_inserted_id is null or not v_is_behavioral then
    return true;
  end if;

  -- Behavioral violation: increment global attempt violation counter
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
