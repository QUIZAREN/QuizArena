-- =============================================================================
-- QuizArena — Security & Performance Hardening
-- PostgreSQL / Supabase Migration 000004
-- =============================================================================

-- 1. Make get_server_time() SECURITY INVOKER (no elevated privileges needed)
create or replace function public.get_server_time()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select now();
$$;

-- 2. Revoke default PUBLIC / anon EXECUTE on all SECURITY DEFINER functions
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.prevent_profile_privilege_escalation() from public, anon, authenticated;
revoke all on function public.current_user_role() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_approved_teacher() from public, anon;
revoke all on function public.is_student() from public, anon;
revoke all on function public.is_student_assigned_to_quiz(uuid, uuid) from public, anon;
revoke all on function public.is_teacher_of_student(uuid, uuid) from public, anon;
revoke all on function public.is_student_in_class(uuid, uuid) from public, anon;

grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_approved_teacher() to authenticated;
grant execute on function public.is_student() to authenticated;
grant execute on function public.is_student_assigned_to_quiz(uuid, uuid) to authenticated;
grant execute on function public.is_teacher_of_student(uuid, uuid) to authenticated;
grant execute on function public.is_student_in_class(uuid, uuid) to authenticated;

revoke all on function public.review_teacher_account(uuid, public.account_status) from public, anon;
grant execute on function public.review_teacher_account(uuid, public.account_status) to authenticated;

revoke all on function public.search_students_for_teacher(text) from public, anon;
grant execute on function public.search_students_for_teacher(text) to authenticated;

revoke all on function public.publish_quiz(uuid) from public, anon;
grant execute on function public.publish_quiz(uuid) to authenticated;

revoke all on function public.duplicate_quiz(uuid) from public, anon;
grant execute on function public.duplicate_quiz(uuid) to authenticated;

revoke all on function public.list_student_quizzes() from public, anon;
grant execute on function public.list_student_quizzes() to authenticated;

revoke all on function public.start_or_resume_attempt(uuid) from public, anon;
grant execute on function public.start_or_resume_attempt(uuid) to authenticated;

revoke all on function public.get_attempt_state(uuid) from public, anon;
grant execute on function public.get_attempt_state(uuid) to authenticated;

revoke all on function public.save_attempt_answer(uuid, uuid, uuid) from public, anon;
grant execute on function public.save_attempt_answer(uuid, uuid, uuid) to authenticated;

revoke all on function public.submit_attempt(uuid) from public, anon;
grant execute on function public.submit_attempt(uuid) to authenticated;

revoke all on function public.get_attempt_correction(uuid) from public, anon;
grant execute on function public.get_attempt_correction(uuid) to authenticated;

revoke all on function public.record_smartguard_event(
  uuid,
  text,
  public.smartguard_event_type,
  public.smartguard_category,
  public.smartguard_outcome,
  public.smartguard_stage,
  integer
) from public, anon;
grant execute on function public.record_smartguard_event(
  uuid,
  text,
  public.smartguard_event_type,
  public.smartguard_category,
  public.smartguard_outcome,
  public.smartguard_stage,
  integer
) to authenticated;

revoke all on function public.get_leaderboard(uuid) from public, anon;
grant execute on function public.get_leaderboard(uuid) to authenticated;

revoke all on function public.get_quiz_analytics(uuid) from public, anon;
grant execute on function public.get_quiz_analytics(uuid) to authenticated;

revoke all on function public.get_quiz_monitoring(uuid) from public, anon;
grant execute on function public.get_quiz_monitoring(uuid) to authenticated;

revoke all on function public.import_questions_batch(jsonb) from public, anon;
grant execute on function public.import_questions_batch(jsonb) to authenticated;

-- 3. Add covering indexes for foreign keys flagged by performance advisor
create index if not exists idx_attempt_answers_selected_choice
  on public.attempt_answers (selected_choice_id)
  where selected_choice_id is not null;

create index if not exists idx_profiles_approved_by
  on public.profiles (approved_by)
  where approved_by is not null;

-- 4. Wrap auth.uid() in (select auth.uid()) in RLS policies for initplan optimization
alter policy "profiles_select_own" on public.profiles using (id = (select auth.uid()));
alter policy "profiles_select_teacher_authorized_students" on public.profiles
  using (
    public.is_approved_teacher()
    and role = 'student'
    and public.is_teacher_of_student((select auth.uid()), id)
  );
alter policy "profiles_update_own_safe" on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

alter policy "classes_teacher_all" on public.classes
  using (public.is_approved_teacher() and teacher_id = (select auth.uid()))
  with check (public.is_approved_teacher() and teacher_id = (select auth.uid()));
alter policy "classes_student_read_member" on public.classes
  using (public.is_student() and public.is_student_in_class(id, (select auth.uid())));

alter policy "class_members_teacher_all" on public.class_members
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = (select auth.uid())
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = (select auth.uid())
    )
  );
alter policy "class_members_student_read_own" on public.class_members
  using (public.is_student() and student_id = (select auth.uid()));

alter policy "questions_teacher_own_all" on public.questions
  using (public.is_approved_teacher() and teacher_id = (select auth.uid()))
  with check (public.is_approved_teacher() and teacher_id = (select auth.uid()));

alter policy "question_choices_teacher_own_all" on public.question_choices
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.questions q
      where q.id = question_choices.question_id
        and q.teacher_id = (select auth.uid())
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.questions q
      where q.id = question_choices.question_id
        and q.teacher_id = (select auth.uid())
    )
  );

alter policy "quizzes_teacher_own_all" on public.quizzes
  using (public.is_approved_teacher() and teacher_id = (select auth.uid()))
  with check (public.is_approved_teacher() and teacher_id = (select auth.uid()));
alter policy "quizzes_student_read_assigned" on public.quizzes
  using (public.is_student() and public.is_student_assigned_to_quiz(id, (select auth.uid())));

alter policy "quiz_questions_teacher_own_all" on public.quiz_questions
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.teacher_id = (select auth.uid())
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.teacher_id = (select auth.uid())
    )
  );

alter policy "quiz_assignments_teacher_own_all" on public.quiz_assignments
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_assignments.quiz_id
        and q.teacher_id = (select auth.uid())
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_assignments.quiz_id
        and q.teacher_id = (select auth.uid())
    )
  );
alter policy "quiz_assignments_student_read_own" on public.quiz_assignments
  using (
    public.is_student()
    and (
      student_id = (select auth.uid())
      or (class_id is not null and public.is_student_in_class(class_id, (select auth.uid())))
    )
  );

alter policy "attempts_student_read_own" on public.attempts
  using (public.is_student() and student_id = (select auth.uid()));
alter policy "attempts_teacher_read_own_quizzes" on public.attempts
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = attempts.quiz_id
        and q.teacher_id = (select auth.uid())
    )
  );

alter policy "attempt_answers_student_read_own" on public.attempt_answers
  using (
    public.is_student()
    and exists (
      select 1 from public.attempts a
      where a.id = attempt_answers.attempt_id
        and a.student_id = (select auth.uid())
    )
  );
alter policy "attempt_answers_teacher_read_own_quizzes" on public.attempt_answers
  using (
    public.is_approved_teacher()
    and exists (
      select 1
      from public.attempts a
      join public.quizzes q on q.id = a.quiz_id
      where a.id = attempt_answers.attempt_id
        and q.teacher_id = (select auth.uid())
    )
  );

alter policy "smartguard_events_student_read_own" on public.smartguard_events
  using (
    public.is_student()
    and exists (
      select 1 from public.attempts a
      where a.id = smartguard_events.attempt_id
        and a.student_id = (select auth.uid())
    )
  );
alter policy "smartguard_events_teacher_read_own_quizzes" on public.smartguard_events
  using (
    public.is_approved_teacher()
    and exists (
      select 1
      from public.attempts a
      join public.quizzes q on q.id = a.quiz_id
      where a.id = smartguard_events.attempt_id
        and q.teacher_id = (select auth.uid())
    )
  );
