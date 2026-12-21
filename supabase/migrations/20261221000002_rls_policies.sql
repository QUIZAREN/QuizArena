-- =============================================================================
-- QuizArena — Row Level Security Policies & Privilege Guards
-- PostgreSQL / Supabase Migration 000002
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Role & Ownership Helper Functions (SECURITY DEFINER, fixed search_path)
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and account_status = 'approved'
  );
$$;

create or replace function public.is_approved_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'teacher'
      and account_status = 'approved'
  );
$$;

create or replace function public.is_student()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'student'
      and account_status = 'approved'
  );
$$;

create or replace function public.is_student_assigned_to_quiz(
  p_quiz_id uuid,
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
    from public.quizzes q
    where q.id = p_quiz_id
      and q.status = 'published'
      and (
        q.assessment_type = 'revision'
        or exists (
          select 1 from public.quiz_assignments qa
          where qa.quiz_id = q.id
            and qa.student_id = p_student_id
        )
        or exists (
          select 1
          from public.quiz_assignments qa
          join public.class_members cm on cm.class_id = qa.class_id
          where qa.quiz_id = q.id
            and cm.student_id = p_student_id
        )
      )
  );
$$;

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
    from public.classes c
    join public.class_members cm on cm.class_id = c.id
    where c.teacher_id = p_teacher_id
      and cm.student_id = p_student_id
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

create or replace function public.is_student_in_class(
  p_class_id uuid,
  p_student_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.class_members cm
    where cm.class_id = p_class_id
      and cm.student_id = p_student_id
  );
$$;

-- -----------------------------------------------------------------------------
-- Privilege Escalation Guard on profiles
-- Blocks self-promotion to admin/teacher, self-approval, or point tampering.
-- -----------------------------------------------------------------------------
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow trusted server/migration contexts where auth.uid() is null and caller is postgres/service_role.
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: role cannot be modified.';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Forbidden: account status cannot be modified.';
    end if;
    if new.total_earned_points is distinct from old.total_earned_points then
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

drop trigger if exists trg_profiles_prevent_escalation on public.profiles;
create trigger trg_profiles_prevent_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- -----------------------------------------------------------------------------
-- Enable Row Level Security on every table
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.questions enable row level security;
alter table public.question_choices enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_assignments enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.smartguard_events enable row level security;

-- Revoke anonymous access across all domain tables
revoke all on public.profiles from anon;
revoke all on public.classes from anon;
revoke all on public.class_members from anon;
revoke all on public.questions from anon;
revoke all on public.question_choices from anon;
revoke all on public.quizzes from anon;
revoke all on public.quiz_questions from anon;
revoke all on public.quiz_assignments from anon;
revoke all on public.attempts from anon;
revoke all on public.attempt_answers from anon;
revoke all on public.smartguard_events from anon;

-- -----------------------------------------------------------------------------
-- profiles policies
-- -----------------------------------------------------------------------------
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

create policy "profiles_select_admin"
  on public.profiles for select
  to authenticated
  using (public.is_admin());

create policy "profiles_select_teacher_authorized_students"
  on public.profiles for select
  to authenticated
  using (
    public.is_approved_teacher()
    and role = 'student'
    and public.is_teacher_of_student(auth.uid(), id)
  );

create policy "profiles_update_own_safe"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles_update_admin"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- classes policies
-- -----------------------------------------------------------------------------
create policy "classes_teacher_all"
  on public.classes for all
  to authenticated
  using (public.is_approved_teacher() and teacher_id = auth.uid())
  with check (public.is_approved_teacher() and teacher_id = auth.uid());

create policy "classes_student_read_member"
  on public.classes for select
  to authenticated
  using (public.is_student() and public.is_student_in_class(id, auth.uid()));

create policy "classes_admin_read"
  on public.classes for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- class_members policies
-- -----------------------------------------------------------------------------
create policy "class_members_teacher_all"
  on public.class_members for all
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = auth.uid()
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = auth.uid()
    )
  );

create policy "class_members_student_read_own"
  on public.class_members for select
  to authenticated
  using (public.is_student() and student_id = auth.uid());

create policy "class_members_admin_read"
  on public.class_members for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- questions policies (NO direct student SELECT — students use RPCs only)
-- -----------------------------------------------------------------------------
create policy "questions_teacher_own_all"
  on public.questions for all
  to authenticated
  using (public.is_approved_teacher() and teacher_id = auth.uid())
  with check (public.is_approved_teacher() and teacher_id = auth.uid());

create policy "questions_teacher_read_library"
  on public.questions for select
  to authenticated
  using (public.is_approved_teacher() and is_library = true);

create policy "questions_admin_read"
  on public.questions for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- question_choices policies (STRICT: NEVER readable directly by students)
-- -----------------------------------------------------------------------------
create policy "question_choices_teacher_own_all"
  on public.question_choices for all
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.questions q
      where q.id = question_choices.question_id
        and q.teacher_id = auth.uid()
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.questions q
      where q.id = question_choices.question_id
        and q.teacher_id = auth.uid()
    )
  );

create policy "question_choices_teacher_read_library"
  on public.question_choices for select
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.questions q
      where q.id = question_choices.question_id
        and q.is_library = true
    )
  );

create policy "question_choices_admin_read"
  on public.question_choices for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- quizzes policies
-- -----------------------------------------------------------------------------
create policy "quizzes_teacher_own_all"
  on public.quizzes for all
  to authenticated
  using (public.is_approved_teacher() and teacher_id = auth.uid())
  with check (public.is_approved_teacher() and teacher_id = auth.uid());

create policy "quizzes_student_read_assigned"
  on public.quizzes for select
  to authenticated
  using (public.is_student() and public.is_student_assigned_to_quiz(id, auth.uid()));

create policy "quizzes_admin_read"
  on public.quizzes for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- quiz_questions policies
-- -----------------------------------------------------------------------------
create policy "quiz_questions_teacher_own_all"
  on public.quiz_questions for all
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.teacher_id = auth.uid()
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.teacher_id = auth.uid()
    )
  );

create policy "quiz_questions_admin_read"
  on public.quiz_questions for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- quiz_assignments policies
-- -----------------------------------------------------------------------------
create policy "quiz_assignments_teacher_own_all"
  on public.quiz_assignments for all
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_assignments.quiz_id
        and q.teacher_id = auth.uid()
    )
  )
  with check (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_assignments.quiz_id
        and q.teacher_id = auth.uid()
    )
  );

create policy "quiz_assignments_student_read_own"
  on public.quiz_assignments for select
  to authenticated
  using (
    public.is_student()
    and (
      student_id = auth.uid()
      or (class_id is not null and public.is_student_in_class(class_id, auth.uid()))
    )
  );

create policy "quiz_assignments_admin_read"
  on public.quiz_assignments for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- attempts policies (NO direct client INSERT/UPDATE — mutated only via RPCs)
-- -----------------------------------------------------------------------------
create policy "attempts_student_read_own"
  on public.attempts for select
  to authenticated
  using (public.is_student() and student_id = auth.uid());

create policy "attempts_teacher_read_own_quizzes"
  on public.attempts for select
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1 from public.quizzes q
      where q.id = attempts.quiz_id
        and q.teacher_id = auth.uid()
    )
  );

create policy "attempts_admin_read"
  on public.attempts for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- attempt_answers policies (NO direct client writes — mutated only via RPCs)
-- -----------------------------------------------------------------------------
create policy "attempt_answers_student_read_own"
  on public.attempt_answers for select
  to authenticated
  using (
    public.is_student()
    and exists (
      select 1 from public.attempts a
      where a.id = attempt_answers.attempt_id
        and a.student_id = auth.uid()
    )
  );

create policy "attempt_answers_teacher_read_own_quizzes"
  on public.attempt_answers for select
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1
      from public.attempts a
      join public.quizzes q on q.id = a.quiz_id
      where a.id = attempt_answers.attempt_id
        and q.teacher_id = auth.uid()
    )
  );

create policy "attempt_answers_admin_read"
  on public.attempt_answers for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- smartguard_events policies (read-only for student own / quiz teacher; write via RPC)
-- -----------------------------------------------------------------------------
create policy "smartguard_events_student_read_own"
  on public.smartguard_events for select
  to authenticated
  using (
    public.is_student()
    and exists (
      select 1 from public.attempts a
      where a.id = smartguard_events.attempt_id
        and a.student_id = auth.uid()
    )
  );

create policy "smartguard_events_teacher_read_own_quizzes"
  on public.smartguard_events for select
  to authenticated
  using (
    public.is_approved_teacher()
    and exists (
      select 1
      from public.attempts a
      join public.quizzes q on q.id = a.quiz_id
      where a.id = smartguard_events.attempt_id
        and q.teacher_id = auth.uid()
    )
  );

create policy "smartguard_events_admin_read"
  on public.smartguard_events for select
  to authenticated
  using (public.is_admin());
