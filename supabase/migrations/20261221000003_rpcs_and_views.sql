-- =============================================================================
-- QuizArena — Server-Authoritative RPC Functions
-- PostgreSQL / Supabase Migration 000003
-- =============================================================================
-- Every mutation affecting grading, timing, expiration, authorization,
-- earned points, SmartGuard event logging, or teacher approval goes through
-- validated SECURITY DEFINER RPCs with strict auth.uid() checks.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Server clock reference
-- -----------------------------------------------------------------------------
create or replace function public.get_server_time()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select now();
$$;

grant execute on function public.get_server_time() to authenticated, anon;

-- -----------------------------------------------------------------------------
-- Internal helper: recompute student's total_earned_points from submitted attempts
-- Level rule: 100 accumulated earned points per level (floor(pts / 100) + 1)
-- -----------------------------------------------------------------------------
create or replace function public.recompute_student_points(p_student_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer;
begin
  select coalesce(sum(a.earned_points), 0)
    into v_total
  from public.attempts a
  where a.student_id = p_student_id
    and a.status = 'submitted'
    and a.earned_points is not null;

  update public.profiles
     set total_earned_points = v_total
   where id = p_student_id;

  return v_total;
end;
$$;

revoke all on function public.recompute_student_points(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Internal helper: grade an attempt against question_choices.is_correct
-- -----------------------------------------------------------------------------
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

    if v_ans.id is null or v_ans.selected_choice_id is null then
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
         duration_elapsed_seconds = coalesce(v_elapsed, 0)
   where id = v_attempt.id
   returning * into v_attempt;

  perform public.recompute_student_points(v_attempt.student_id);

  return v_attempt;
end;
$$;

revoke all on function public.grade_attempt_internal(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Internal helper: expire a Devoir attempt WITHOUT grading saved answers
-- -----------------------------------------------------------------------------
create or replace function public.expire_devoir_attempt_internal(p_attempt_id uuid)
returns public.attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_now timestamptz := now();
begin
  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if v_attempt.id is null then
    raise exception 'Attempt not found.';
  end if;
  if v_attempt.status <> 'in_progress' then
    return v_attempt;
  end if;

  update public.attempts
     set status = 'expired',
         expired_at = v_now,
         duration_elapsed_seconds = greatest(
           0,
           floor(extract(epoch from (coalesce(v_attempt.expires_at, v_now) - v_attempt.started_at)))::integer
         ),
         correct_count = null,
         incorrect_count = null,
         unanswered_count = null,
         earned_points = null,
         total_points = null,
         score_percent = null
   where id = v_attempt.id
   returning * into v_attempt;

  return v_attempt;
end;
$$;

revoke all on function public.expire_devoir_attempt_internal(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Admin RPC: approve / reject / suspend teacher account
-- -----------------------------------------------------------------------------
create or replace function public.review_teacher_account(
  p_teacher_id uuid,
  p_decision public.account_status
)
returns public.profiles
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

  return v_profile;
end;
$$;

grant execute on function public.review_teacher_account(uuid, public.account_status) to authenticated;

-- -----------------------------------------------------------------------------
-- Teacher RPC: find existing student by email to enroll in a class or assign quiz
-- -----------------------------------------------------------------------------
create or replace function public.search_students_for_teacher(p_query text default '')
returns table (
  id uuid,
  email text,
  full_name text,
  grade_level text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
begin
  if not public.is_approved_teacher() then
    raise exception 'Forbidden: approved teacher access required.';
  end if;

  return query
    select p.id, p.email, p.full_name, p.grade_level
    from public.profiles p
    where p.role = 'student'
      and p.account_status = 'approved'
      and (
        v_q = ''
        or lower(p.email) like '%' || v_q || '%'
        or lower(p.full_name) like '%' || v_q || '%'
        or lower(coalesce(p.grade_level, '')) like '%' || v_q || '%'
      )
    order by p.full_name asc
    limit 100;
end;
$$;

grant execute on function public.search_students_for_teacher(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Teacher RPC: publish quiz with strict validation
-- -----------------------------------------------------------------------------
create or replace function public.publish_quiz(p_quiz_id uuid)
returns public.quizzes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz public.quizzes;
  v_q_count integer;
  v_missing_correct integer;
  v_recipient_count integer;
begin
  if not public.is_approved_teacher() then
    raise exception 'Forbidden: approved teacher access required.';
  end if;

  select * into v_quiz
  from public.quizzes
  where id = p_quiz_id
    and teacher_id = auth.uid()
  for update;

  if v_quiz.id is null then
    raise exception 'Quiz not found or not owned by current teacher.';
  end if;

  select count(*) into v_q_count
  from public.quiz_questions
  where quiz_id = v_quiz.id;

  if v_q_count = 0 then
    raise exception 'Add at least one question before publishing this quiz.';
  end if;

  select count(*) into v_missing_correct
  from public.quiz_questions qq
  where qq.quiz_id = v_quiz.id
    and not exists (
      select 1 from public.question_choices c
      where c.question_id = qq.question_id
        and c.is_correct = true
    );

  if v_missing_correct > 0 then
    raise exception 'Every question must have one marked correct choice before publishing.';
  end if;

  if v_quiz.assessment_type = 'devoir' then
    if v_quiz.available_from is null or v_quiz.deadline_at is null or v_quiz.duration_seconds is null then
      raise exception 'Devoir requires availability start, global deadline, and personal duration.';
    end if;
    if v_quiz.available_from >= v_quiz.deadline_at then
      raise exception 'Availability start must be before the global deadline.';
    end if;
    select count(*) into v_recipient_count from public.quiz_assignments where quiz_id = v_quiz.id;
    if v_recipient_count = 0 then
      raise exception 'Select at least one student or group before publishing this Devoir.';
    end if;
  elsif v_quiz.assessment_type = 'test' then
    if v_quiz.scheduled_start_at is null then
      raise exception 'Test requires a scheduled start date and time.';
    end if;
    select count(*) into v_recipient_count from public.quiz_assignments where quiz_id = v_quiz.id;
    if v_recipient_count = 0 then
      raise exception 'Select at least one student or group before publishing this Test.';
    end if;
  end if;

  update public.quizzes
     set status = 'published',
         published_at = coalesce(published_at, now())
   where id = v_quiz.id
   returning * into v_quiz;

  return v_quiz;
end;
$$;

grant execute on function public.publish_quiz(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: list all accessible published quizzes with server-computed state
-- -----------------------------------------------------------------------------
create or replace function public.list_student_quizzes()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_student_id uuid := auth.uid();
  v_now timestamptz := now();
  v_result jsonb;
begin
  if not public.is_student() then
    raise exception 'Forbidden: student access required.';
  end if;

  select coalesce(jsonb_agg(item order by item ->> 'sort_key' asc), '[]'::jsonb)
    into v_result
  from (
    select jsonb_build_object(
      'id', q.id,
      'title', q.title,
      'description', q.description,
      'subject', q.subject,
      'grade_level', q.grade_level,
      'assessment_type', q.assessment_type,
      'status', q.status,
      'question_count', (select count(*) from public.quiz_questions qq where qq.quiz_id = q.id),
      'total_points', coalesce((select sum(qq.points) from public.quiz_questions qq where qq.quiz_id = q.id), 0),
      'max_attempts', q.max_attempts,
      'show_correction', q.show_correction,
      'available_from', q.available_from,
      'deadline_at', q.deadline_at,
      'duration_seconds', q.duration_seconds,
      'scheduled_start_at', q.scheduled_start_at,
      'early_open_minutes', q.early_open_minutes,
      'countdown_seconds', q.countdown_seconds,
      'question_duration_seconds', q.question_duration_seconds,
      'attempts_used', (
        select count(*) from public.attempts a
        where a.quiz_id = q.id and a.student_id = v_student_id
      ),
      'in_progress_attempt_id', (
        select a.id from public.attempts a
        where a.quiz_id = q.id and a.student_id = v_student_id and a.status = 'in_progress'
        limit 1
      ),
      'latest_attempt', (
        select jsonb_build_object(
          'id', a.id,
          'status', a.status,
          'score_percent', a.score_percent,
          'earned_points', a.earned_points,
          'total_points', a.total_points,
          'submitted_at', a.submitted_at,
          'expired_at', a.expired_at
        )
        from public.attempts a
        where a.quiz_id = q.id and a.student_id = v_student_id
        order by a.attempt_number desc
        limit 1
      ),
      'server_now', v_now,
      'sort_key', coalesce(q.scheduled_start_at, q.deadline_at, q.published_at, q.created_at)::text
    ) as item
    from public.quizzes q
    where public.is_student_assigned_to_quiz(q.id, v_student_id)
  ) sub;

  return v_result;
end;
$$;

grant execute on function public.list_student_quizzes() to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: build server-authoritative attempt state payload
-- Questions are NEVER returned during a Test's waiting or 3s countdown phases.
-- question_choices.is_correct is NEVER included here.
-- -----------------------------------------------------------------------------
create or replace function public.build_attempt_state_payload(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
  v_now timestamptz := now();
  v_q_count integer;
  v_phase text := 'active';
  v_open_at timestamptz;
  v_questions_start_at timestamptz;
  v_test_end_at timestamptz;
  v_active_index integer := null;
  v_q_remaining numeric := null;
  v_countdown_remaining numeric := null;
  v_remaining_seconds integer := null;
  v_questions jsonb := '[]'::jsonb;
  v_answers jsonb := '{}'::jsonb;
begin
  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if v_attempt.id is null then
    raise exception 'Attempt not found.';
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;
  v_q_count := coalesce(array_length(v_attempt.question_order, 1), 0);

  -- Enforce expiration / completion server-side before returning state.
  if v_quiz.assessment_type = 'devoir' and v_attempt.status = 'in_progress' then
    if v_attempt.expires_at is not null and v_now >= v_attempt.expires_at then
      v_attempt := public.expire_devoir_attempt_internal(v_attempt.id);
    end if;
  elsif v_quiz.assessment_type = 'test' then
    v_open_at := v_quiz.scheduled_start_at - make_interval(mins => coalesce(v_quiz.early_open_minutes, 15));
    v_questions_start_at := v_quiz.scheduled_start_at + make_interval(secs => coalesce(v_quiz.countdown_seconds, 3));
    v_test_end_at := v_questions_start_at + make_interval(secs => v_q_count * coalesce(v_quiz.question_duration_seconds, 25));

    if v_now >= v_test_end_at and v_attempt.status = 'in_progress' then
      v_attempt := public.grade_attempt_internal(v_attempt.id);
    end if;
  end if;

  -- Determine phase & timing
  if v_attempt.status = 'submitted' then
    v_phase := 'submitted';
  elsif v_attempt.status = 'expired' then
    v_phase := 'expired';
  elsif v_quiz.assessment_type = 'revision' then
    v_phase := 'active';
  elsif v_quiz.assessment_type = 'devoir' then
    v_phase := 'active';
    v_remaining_seconds := greatest(0, floor(extract(epoch from (v_attempt.expires_at - v_now)))::integer);
  elsif v_quiz.assessment_type = 'test' then
    if v_now < v_open_at then
      v_phase := 'too_early';
    elsif v_now < v_quiz.scheduled_start_at then
      v_phase := 'waiting';
    elsif v_now < v_questions_start_at then
      v_phase := 'countdown';
      v_countdown_remaining := greatest(0, extract(epoch from (v_questions_start_at - v_now)));
    elsif v_now < v_test_end_at then
      v_phase := 'active';
      v_active_index := least(
        greatest(0, v_q_count - 1),
        floor(extract(epoch from (v_now - v_questions_start_at)) / v_quiz.question_duration_seconds)::integer
      );
      v_q_remaining := greatest(
        0,
        v_quiz.question_duration_seconds
        - (extract(epoch from (v_now - v_questions_start_at)) - (v_active_index * v_quiz.question_duration_seconds))
      );
      v_remaining_seconds := greatest(0, floor(extract(epoch from (v_test_end_at - v_now)))::integer);
    else
      v_phase := 'submitted';
    end if;
  end if;

  -- Load saved answers map { question_id: selected_choice_id }
  select coalesce(jsonb_object_agg(aa.question_id::text, aa.selected_choice_id), '{}'::jsonb)
    into v_answers
  from public.attempt_answers aa
  where aa.attempt_id = v_attempt.id
    and aa.selected_choice_id is not null;

  -- Load questions strictly WITHOUT is_correct and strictly withheld before Test starts
  if v_phase = 'active' then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', q.id,
          'position', ord.pos - 1,
          'prompt', q.prompt,
          'points', qq.points,
          'difficulty', q.difficulty,
          'choices', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', c.id,
                'position', c.position,
                'label', c.label
              ) order by c.position asc
            )
            from public.question_choices c
            where c.question_id = q.id
          ), '[]'::jsonb)
        ) order by ord.pos asc
      ),
      '[]'::jsonb
    )
      into v_questions
    from unnest(v_attempt.question_order) with ordinality as ord(qid, pos)
    join public.questions q on q.id = ord.qid
    join public.quiz_questions qq on qq.quiz_id = v_quiz.id and qq.question_id = ord.qid
    where v_quiz.assessment_type <> 'test'
       or (ord.pos - 1) = v_active_index;
  end if;

  return jsonb_build_object(
    'server_now', v_now,
    'phase', v_phase,
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'quiz_id', v_attempt.quiz_id,
      'student_id', v_attempt.student_id,
      'attempt_number', v_attempt.attempt_number,
      'status', v_attempt.status,
      'started_at', v_attempt.started_at,
      'expires_at', v_attempt.expires_at,
      'submitted_at', v_attempt.submitted_at,
      'expired_at', v_attempt.expired_at,
      'correct_count', v_attempt.correct_count,
      'incorrect_count', v_attempt.incorrect_count,
      'unanswered_count', v_attempt.unanswered_count,
      'earned_points', v_attempt.earned_points,
      'total_points', v_attempt.total_points,
      'score_percent', v_attempt.score_percent,
      'duration_elapsed_seconds', v_attempt.duration_elapsed_seconds
    ),
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'title', v_quiz.title,
      'description', v_quiz.description,
      'subject', v_quiz.subject,
      'grade_level', v_quiz.grade_level,
      'assessment_type', v_quiz.assessment_type,
      'show_correction', v_quiz.show_correction,
      'passing_score_percent', v_quiz.passing_score_percent,
      'max_attempts', v_quiz.max_attempts,
      'available_from', v_quiz.available_from,
      'deadline_at', v_quiz.deadline_at,
      'duration_seconds', v_quiz.duration_seconds,
      'scheduled_start_at', v_quiz.scheduled_start_at,
      'early_open_minutes', v_quiz.early_open_minutes,
      'countdown_seconds', v_quiz.countdown_seconds,
      'question_duration_seconds', v_quiz.question_duration_seconds,
      'question_count', v_q_count
    ),
    'timing', jsonb_build_object(
      'remaining_seconds', v_remaining_seconds,
      'active_question_index', v_active_index,
      'question_remaining_seconds', v_q_remaining,
      'countdown_remaining_seconds', v_countdown_remaining,
      'open_at', v_open_at,
      'questions_start_at', v_questions_start_at,
      'ends_at', v_test_end_at
    ),
    'questions', v_questions,
    'answers', v_answers
  );
end;
$$;

revoke all on function public.build_attempt_state_payload(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: start or resume an attempt
-- -----------------------------------------------------------------------------
create or replace function public.start_or_resume_attempt(p_quiz_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid := auth.uid();
  v_now timestamptz := now();
  v_quiz public.quizzes;
  v_existing public.attempts;
  v_attempt_count integer;
  v_order uuid[];
  v_expires_at timestamptz := null;
  v_open_at timestamptz;
  v_questions_start_at timestamptz;
  v_test_end_at timestamptz;
  v_q_count integer;
begin
  if not public.is_student() then
    raise exception 'Forbidden: student access required.';
  end if;

  if not public.is_student_assigned_to_quiz(p_quiz_id, v_student_id) then
    raise exception 'Forbidden: you are not authorized to access this assessment.';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;

  -- Check if student already has an in-progress attempt (resume WITHOUT resetting timer)
  select * into v_existing
  from public.attempts
  where quiz_id = p_quiz_id
    and student_id = v_student_id
    and status = 'in_progress'
  limit 1;

  if v_existing.id is not null then
    return public.build_attempt_state_payload(v_existing.id);
  end if;

  -- Enforce availability window before creating a new attempt
  select count(*) into v_q_count from public.quiz_questions where quiz_id = p_quiz_id;
  if v_q_count = 0 then
    raise exception 'This quiz has no questions.';
  end if;

  select count(*) into v_attempt_count
  from public.attempts
  where quiz_id = p_quiz_id
    and student_id = v_student_id;

  if v_attempt_count >= v_quiz.max_attempts then
    raise exception 'Maximum number of attempts reached.';
  end if;

  if v_quiz.assessment_type = 'devoir' then
    if v_now < v_quiz.available_from then
      raise exception 'This Devoir is not open yet.';
    end if;
    if v_now >= v_quiz.deadline_at then
      raise exception 'The deadline for this Devoir has passed.';
    end if;
    v_expires_at := least(v_now + make_interval(secs => v_quiz.duration_seconds), v_quiz.deadline_at);
  elsif v_quiz.assessment_type = 'test' then
    v_open_at := v_quiz.scheduled_start_at - make_interval(mins => coalesce(v_quiz.early_open_minutes, 15));
    v_questions_start_at := v_quiz.scheduled_start_at + make_interval(secs => coalesce(v_quiz.countdown_seconds, 3));
    v_test_end_at := v_questions_start_at + make_interval(secs => v_q_count * coalesce(v_quiz.question_duration_seconds, 25));

    if v_now < v_open_at then
      raise exception 'The Test waiting room opens 15 minutes before the scheduled start.';
    end if;
    if v_now >= v_test_end_at then
      raise exception 'This Test has already finished.';
    end if;
    v_expires_at := v_test_end_at;
  end if;

  -- Shared deterministic order for Tests (never shuffled per student); optional shuffle for Révision/Devoir
  if v_quiz.shuffle_questions and v_quiz.assessment_type <> 'test' then
    select array_agg(qq.question_id order by random())
      into v_order
    from public.quiz_questions qq
    where qq.quiz_id = p_quiz_id;
  else
    select array_agg(qq.question_id order by qq.position asc)
      into v_order
    from public.quiz_questions qq
    where qq.quiz_id = p_quiz_id;
  end if;

  insert into public.attempts (
    quiz_id,
    student_id,
    attempt_number,
    status,
    started_at,
    expires_at,
    question_order
  ) values (
    p_quiz_id,
    v_student_id,
    v_attempt_count + 1,
    'in_progress',
    v_now,
    v_expires_at,
    coalesce(v_order, '{}')
  )
  returning * into v_existing;

  return public.build_attempt_state_payload(v_existing.id);
end;
$$;

grant execute on function public.start_or_resume_attempt(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: sync / get current state of an attempt (refresh / reconnection)
-- -----------------------------------------------------------------------------
create or replace function public.get_attempt_state(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
begin
  if not public.is_student() then
    raise exception 'Forbidden: student access required.';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
    and student_id = auth.uid();

  if v_attempt.id is null then
    raise exception 'Attempt not found.';
  end if;

  return public.build_attempt_state_payload(v_attempt.id);
end;
$$;

grant execute on function public.get_attempt_state(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: save a single answer (enforces server timing & Test active question)
-- -----------------------------------------------------------------------------
create or replace function public.save_attempt_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_choice_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
  v_now timestamptz := now();
  v_q_count integer;
  v_questions_start_at timestamptz;
  v_test_end_at timestamptz;
  v_active_index integer;
  v_active_qid uuid;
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

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('saved', false, 'reason', v_attempt.status::text);
  end if;

  -- Verify question belongs to attempt and choice belongs to question
  if not (p_question_id = any(v_attempt.question_order)) then
    raise exception 'Question does not belong to this attempt.';
  end if;

  if p_choice_id is not null and not exists (
    select 1 from public.question_choices c
    where c.id = p_choice_id and c.question_id = p_question_id
  ) then
    raise exception 'Choice does not belong to this question.';
  end if;

  -- Enforce Devoir personal timer & global deadline (mark expired without grading)
  if v_quiz.assessment_type = 'devoir' then
    if v_attempt.expires_at is not null and v_now >= v_attempt.expires_at then
      perform public.expire_devoir_attempt_internal(v_attempt.id);
      return jsonb_build_object('saved', false, 'reason', 'expired');
    end if;
  elsif v_quiz.assessment_type = 'test' then
    v_q_count := coalesce(array_length(v_attempt.question_order, 1), 0);
    v_questions_start_at := v_quiz.scheduled_start_at + make_interval(secs => coalesce(v_quiz.countdown_seconds, 3));
    v_test_end_at := v_questions_start_at + make_interval(secs => v_q_count * coalesce(v_quiz.question_duration_seconds, 25));

    if v_now < v_questions_start_at then
      return jsonb_build_object('saved', false, 'reason', 'not_started');
    end if;
    if v_now >= v_test_end_at then
      perform public.grade_attempt_internal(v_attempt.id);
      return jsonb_build_object('saved', false, 'reason', 'submitted');
    end if;

    v_active_index := least(
      greatest(0, v_q_count - 1),
      floor(extract(epoch from (v_now - v_questions_start_at)) / v_quiz.question_duration_seconds)::integer
    );
    v_active_qid := v_attempt.question_order[v_active_index + 1];

    if p_question_id is distinct from v_active_qid then
      return jsonb_build_object('saved', false, 'reason', 'question_locked');
    end if;
  end if;

  insert into public.attempt_answers (attempt_id, question_id, selected_choice_id, answered_at)
  values (v_attempt.id, p_question_id, p_choice_id, v_now)
  on conflict (attempt_id, question_id) do update
    set selected_choice_id = excluded.selected_choice_id,
        answered_at = excluded.answered_at;

  return jsonb_build_object('saved', true, 'server_now', v_now);
end;
$$;

grant execute on function public.save_attempt_answer(uuid, uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: submit an attempt (server-graded; expired Devoir rejected!)
-- -----------------------------------------------------------------------------
create or replace function public.submit_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
  v_now timestamptz := now();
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

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  if v_attempt.status = 'expired' then
    return public.build_attempt_state_payload(v_attempt.id);
  end if;

  if v_attempt.status = 'submitted' then
    return public.build_attempt_state_payload(v_attempt.id);
  end if;

  -- CRITICAL BUSINESS RULE (confirmed):
  -- When a Devoir's personal timer or global deadline has expired,
  -- mark the attempt as 'expired' WITHOUT grading or auto-submitting saved answers.
  if v_quiz.assessment_type = 'devoir' and v_attempt.expires_at is not null and v_now >= v_attempt.expires_at then
    perform public.expire_devoir_attempt_internal(v_attempt.id);
    return public.build_attempt_state_payload(v_attempt.id);
  end if;

  perform public.grade_attempt_internal(v_attempt.id);
  return public.build_attempt_state_payload(v_attempt.id);
end;
$$;

grant execute on function public.submit_attempt(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: read question-by-question correction AFTER submission only
-- -----------------------------------------------------------------------------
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
        'question_id', q.id,
        'position', ord.pos - 1,
        'prompt', q.prompt,
        'explanation', q.explanation,
        'points', qq.points,
        'earned_points', coalesce(aa.earned_points, 0),
        'selected_choice_id', aa.selected_choice_id,
        'is_correct', coalesce(aa.is_correct, false),
        'is_unanswered', (aa.selected_choice_id is null),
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

  return jsonb_build_object('allowed', true, 'items', v_items);
end;
$$;

grant execute on function public.get_attempt_correction(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Student RPC: record SmartGuard event (idempotent, NO clipboard/answers/PII)
-- Forbidden on Révision assessments.
-- -----------------------------------------------------------------------------
create or replace function public.record_smartguard_event(
  p_attempt_id uuid,
  p_client_event_id text,
  p_event_type public.smartguard_event_type,
  p_category public.smartguard_category,
  p_outcome public.smartguard_outcome,
  p_quiz_stage public.smartguard_stage,
  p_elapsed_quiz_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_quiz public.quizzes;
begin
  if not public.is_student() then
    raise exception 'Forbidden: student access required.';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
    and student_id = auth.uid();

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

  insert into public.smartguard_events (
    attempt_id,
    client_event_id,
    event_type,
    category,
    outcome,
    quiz_stage,
    elapsed_quiz_seconds
  ) values (
    v_attempt.id,
    p_client_event_id,
    p_event_type,
    p_category,
    p_outcome,
    p_quiz_stage,
    greatest(0, p_elapsed_quiz_seconds)
  )
  on conflict (attempt_id, client_event_id) do nothing;

  return true;
end;
$$;

grant execute on function public.record_smartguard_event(
  uuid,
  text,
  public.smartguard_event_type,
  public.smartguard_category,
  public.smartguard_outcome,
  public.smartguard_stage,
  integer
) to authenticated;

-- -----------------------------------------------------------------------------
-- Leaderboard RPC (anonymized/scoped: student sees classmates' first/full name, points, avg — no email or private attempt details)
-- -----------------------------------------------------------------------------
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
                select 1 from public.classes c
                join public.class_members cm on cm.class_id = c.id
                where c.id = p_class_id and c.teacher_id = v_uid and cm.student_id = p.id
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

grant execute on function public.get_leaderboard(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Teacher RPC: quiz analytics (French /20 distribution bands + question stats)
-- Bands: 0–9 (<50%), 10–11 (50–59%), 12–13 (60–69%), 14–15 (70–79%), 16–20 (80–100%)
-- -----------------------------------------------------------------------------
create or replace function public.get_quiz_analytics(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quiz public.quizzes;
  v_distribution jsonb;
  v_question_stats jsonb;
  v_submitted_count integer;
  v_expired_count integer;
  v_in_progress_count integer;
  v_average_score numeric;
  v_pass_rate numeric;
begin
  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if v_quiz.id is null then
    raise exception 'Quiz not found.';
  end if;

  if not (
    (public.is_approved_teacher() and v_quiz.teacher_id = auth.uid())
    or public.is_admin()
  ) then
    raise exception 'Forbidden: not authorized to view analytics for this quiz.';
  end if;

  select
    count(*) filter (where status = 'submitted'),
    count(*) filter (where status = 'expired'),
    count(*) filter (where status = 'in_progress'),
    round(avg(score_percent) filter (where status = 'submitted'), 1),
    round(
      100.0 * count(*) filter (where status = 'submitted' and score_percent >= v_quiz.passing_score_percent)
      / nullif(count(*) filter (where status = 'submitted'), 0),
      1
    )
    into v_submitted_count, v_expired_count, v_in_progress_count, v_average_score, v_pass_rate
  from public.attempts
  where quiz_id = p_quiz_id;

  select jsonb_build_array(
    jsonb_build_object(
      'label', '0–9',
      'min_percent', 0,
      'max_percent', 49,
      'count', count(*) filter (where status = 'submitted' and score_percent < 50)
    ),
    jsonb_build_object(
      'label', '10–11',
      'min_percent', 50,
      'max_percent', 59,
      'count', count(*) filter (where status = 'submitted' and score_percent >= 50 and score_percent < 60)
    ),
    jsonb_build_object(
      'label', '12–13',
      'min_percent', 60,
      'max_percent', 69,
      'count', count(*) filter (where status = 'submitted' and score_percent >= 60 and score_percent < 70)
    ),
    jsonb_build_object(
      'label', '14–15',
      'min_percent', 70,
      'max_percent', 79,
      'count', count(*) filter (where status = 'submitted' and score_percent >= 70 and score_percent < 80)
    ),
    jsonb_build_object(
      'label', '16–20',
      'min_percent', 80,
      'max_percent', 100,
      'count', count(*) filter (where status = 'submitted' and score_percent >= 80)
    )
  )
    into v_distribution
  from public.attempts
  where quiz_id = p_quiz_id;

  select coalesce(
    jsonb_agg(row_json order by (row_json ->> 'error_rate')::numeric desc),
    '[]'::jsonb
  )
    into v_question_stats
  from (
    select jsonb_build_object(
      'question_id', q.id,
      'position', qq.position,
      'prompt', q.prompt,
      'points', qq.points,
      'total_attempts', v_submitted_count,
      'correct_count', count(aa.id) filter (where a.status = 'submitted' and aa.is_correct = true),
      'incorrect_count', count(aa.id) filter (where a.status = 'submitted' and aa.selected_choice_id is not null and aa.is_correct = false),
      'unanswered_count', greatest(
        0,
        v_submitted_count - count(aa.id) filter (where a.status = 'submitted' and aa.selected_choice_id is not null)
      ),
      'error_rate', case
        when v_submitted_count = 0 then 0
        else round(
          100.0 * (
            v_submitted_count - count(aa.id) filter (where a.status = 'submitted' and aa.is_correct = true)
          ) / v_submitted_count
        )::integer
      end
    ) as row_json
    from public.quiz_questions qq
    join public.questions q on q.id = qq.question_id
    left join public.attempts a on a.quiz_id = qq.quiz_id and a.status = 'submitted'
    left join public.attempt_answers aa on aa.attempt_id = a.id and aa.question_id = q.id
    where qq.quiz_id = p_quiz_id
    group by q.id, qq.position, q.prompt, qq.points
  ) stats;

  return jsonb_build_object(
    'quiz_id', v_quiz.id,
    'title', v_quiz.title,
    'assessment_type', v_quiz.assessment_type,
    'submitted_count', v_submitted_count,
    'expired_count', v_expired_count,
    'in_progress_count', v_in_progress_count,
    'average_score', coalesce(v_average_score, 0),
    'pass_rate', coalesce(v_pass_rate, 0),
    'distribution', v_distribution,
    'question_stats', v_question_stats
  );
end;
$$;

grant execute on function public.get_quiz_analytics(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Teacher RPC: live monitoring for a quiz (assigned students + attempt + SmartGuard summary)
-- -----------------------------------------------------------------------------
create or replace function public.get_quiz_monitoring(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quiz public.quizzes;
  v_rows jsonb;
begin
  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if v_quiz.id is null then
    raise exception 'Quiz not found.';
  end if;

  if not (
    (public.is_approved_teacher() and v_quiz.teacher_id = auth.uid())
    or public.is_admin()
  ) then
    raise exception 'Forbidden: not authorized to monitor this quiz.';
  end if;

  with target_students as (
    select distinct p.id, p.full_name, p.grade_level
    from public.profiles p
    where p.role = 'student'
      and (
        (v_quiz.assessment_type = 'revision' and exists (
          select 1 from public.attempts a where a.quiz_id = v_quiz.id and a.student_id = p.id
        ))
        or exists (
          select 1 from public.quiz_assignments qa
          where qa.quiz_id = v_quiz.id and qa.student_id = p.id
        )
        or exists (
          select 1
          from public.quiz_assignments qa
          join public.class_members cm on cm.class_id = qa.class_id
          where qa.quiz_id = v_quiz.id and cm.student_id = p.id
        )
      )
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'student_id', ts.id,
        'full_name', ts.full_name,
        'grade_level', ts.grade_level,
        'attempt_id', a.id,
        'status', coalesce(a.status::text, 'not_started'),
        'started_at', a.started_at,
        'expires_at', a.expires_at,
        'submitted_at', a.submitted_at,
        'expired_at', a.expired_at,
        'score_percent', a.score_percent,
        'earned_points', a.earned_points,
        'total_points', a.total_points,
        'answered_count', (
          select count(*) from public.attempt_answers aa
          where aa.attempt_id = a.id and aa.selected_choice_id is not null
        ),
        'smartguard_preventive_count', (
          select count(*) from public.smartguard_events se
          where se.attempt_id = a.id and se.category = 'preventive'
        ),
        'smartguard_behavioral_count', (
          select count(*) from public.smartguard_events se
          where se.attempt_id = a.id and se.category = 'behavioral'
        )
      ) order by ts.full_name asc
    ),
    '[]'::jsonb
  )
    into v_rows
  from target_students ts
  left join lateral (
    select * from public.attempts att
    where att.quiz_id = v_quiz.id and att.student_id = ts.id
    order by att.attempt_number desc
    limit 1
  ) a on true;

  return jsonb_build_object(
    'server_now', now(),
    'quiz_id', v_quiz.id,
    'title', v_quiz.title,
    'assessment_type', v_quiz.assessment_type,
    'status', v_quiz.status,
    'available_from', v_quiz.available_from,
    'deadline_at', v_quiz.deadline_at,
    'scheduled_start_at', v_quiz.scheduled_start_at,
    'students', v_rows
  );
end;
$$;

grant execute on function public.get_quiz_monitoring(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Teacher RPC: batch import questions & choices atomically
-- -----------------------------------------------------------------------------
create or replace function public.import_questions_batch(p_questions jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_question_id uuid;
  v_choice jsonb;
  v_idx integer;
  v_inserted integer := 0;
begin
  if not public.is_approved_teacher() then
    raise exception 'Forbidden: approved teacher access required.';
  end if;

  if jsonb_typeof(p_questions) <> 'array' then
    raise exception 'Expected an array of questions.';
  end if;

  for v_item in select * from jsonb_array_elements(p_questions)
  loop
    insert into public.questions (
      teacher_id,
      prompt,
      subject,
      difficulty,
      points,
      source,
      explanation
    ) values (
      auth.uid(),
      trim(v_item ->> 'prompt'),
      trim(v_item ->> 'subject'),
      coalesce((v_item ->> 'difficulty')::public.question_difficulty, 'moyen'),
      greatest(1, coalesce((v_item ->> 'points')::integer, 1)),
      coalesce((v_item ->> 'source')::public.question_source, 'import_csv'),
      nullif(trim(coalesce(v_item ->> 'explanation', '')), '')
    )
    returning id into v_question_id;

    v_idx := 0;
    for v_choice in select * from jsonb_array_elements(v_item -> 'choices')
    loop
      insert into public.question_choices (question_id, position, label, is_correct)
      values (
        v_question_id,
        v_idx,
        trim(v_choice ->> 'label'),
        coalesce((v_choice ->> 'is_correct')::boolean, false)
      );
      v_idx := v_idx + 1;
    end loop;

    v_inserted := v_inserted + 1;
  end loop;

  return v_inserted;
end;
$$;

grant execute on function public.import_questions_batch(jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Teacher RPC: clone / duplicate a quiz (settings + questions, as draft)
-- -----------------------------------------------------------------------------
create or replace function public.duplicate_quiz(p_quiz_id uuid)
returns public.quizzes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_src public.quizzes;
  v_copy public.quizzes;
begin
  if not public.is_approved_teacher() then
    raise exception 'Forbidden: approved teacher access required.';
  end if;

  select * into v_src from public.quizzes where id = p_quiz_id and teacher_id = auth.uid();
  if v_src.id is null then
    raise exception 'Quiz not found.';
  end if;

  insert into public.quizzes (
    teacher_id,
    title,
    description,
    subject,
    grade_level,
    assessment_type,
    status,
    points_per_question_default,
    passing_score_percent,
    max_attempts,
    show_correction,
    shuffle_questions,
    available_from,
    deadline_at,
    duration_seconds,
    scheduled_start_at,
    early_open_minutes,
    countdown_seconds,
    question_duration_seconds
  ) values (
    auth.uid(),
    v_src.title || ' (copie)',
    v_src.description,
    v_src.subject,
    v_src.grade_level,
    v_src.assessment_type,
    'draft',
    v_src.points_per_question_default,
    v_src.passing_score_percent,
    v_src.max_attempts,
    v_src.show_correction,
    v_src.shuffle_questions,
    null,
    null,
    v_src.duration_seconds,
    null,
    v_src.early_open_minutes,
    v_src.countdown_seconds,
    v_src.question_duration_seconds
  )
  returning * into v_copy;

  insert into public.quiz_questions (quiz_id, question_id, position, points)
  select v_copy.id, qq.question_id, qq.position, qq.points
  from public.quiz_questions qq
  where qq.quiz_id = v_src.id;

  return v_copy;
end;
$$;

grant execute on function public.duplicate_quiz(uuid) to authenticated;
