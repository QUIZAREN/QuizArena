-- =============================================================================
-- QuizArena — Initial Database Schema
-- PostgreSQL / Supabase Migration 000001
-- =============================================================================
-- Design invariants:
--   1. Three canonical assessment types: revision | devoir | test
--   2. Teacher accounts always start with account_status = 'pending'.
--   3. Admin role can never be self-assigned via auth signup metadata.
--   4. Devoir enforces available_from < deadline_at and duration_seconds > 0.
--   5. Test enforces fixed 15 min early open, 3s countdown, 25s per question.
--   6. Révision forbids recipients, schedule, deadline, and strict timer.
--   7. Devoir attempts expire WITHOUT grading when personal timer or deadline ends.
--   8. Level progression = 100 accumulated earned points per level (floor(pts/100)+1).
--   9. SmartGuard stores only neutral metadata (never clipboard, answers, passwords).
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('student', 'teacher', 'admin');
create type public.account_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.assessment_type as enum ('revision', 'devoir', 'test');
create type public.quiz_status as enum ('draft', 'published', 'archived');
create type public.question_difficulty as enum ('facile', 'moyen', 'difficile');
create type public.question_source as enum (
  'manuelle',
  'bibliotheque',
  'import_csv',
  'import_json',
  'pdf'
);
create type public.attempt_status as enum ('in_progress', 'submitted', 'expired');
create type public.smartguard_event_type as enum (
  'clipboard_copy',
  'clipboard_paste',
  'clipboard_cut',
  'context_menu',
  'restricted_shortcut',
  'tab_hidden',
  'window_blur',
  'fullscreen_exit'
);
create type public.smartguard_category as enum ('preventive', 'behavioral');
create type public.smartguard_outcome as enum ('blocked', 'detected');
create type public.smartguard_stage as enum ('quiz', 'confirm');

-- -----------------------------------------------------------------------------
-- Utility: updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null check (char_length(trim(full_name)) > 0),
  role public.user_role not null,
  account_status public.account_status not null default 'approved',
  subject text,
  grade_level text,
  total_earned_points integer not null default 0 check (total_earned_points >= 0),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_profiles_role_status on public.profiles (role, account_status);
create index idx_profiles_grade_level on public.profiles (grade_level) where role = 'student';
create index idx_profiles_email_lower on public.profiles (lower(email));

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile on auth.users insert.
-- Never trust frontend metadata for 'admin' role or 'approved' teacher status.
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
begin
  if requested_role = 'teacher' then
    resolved_role := 'teacher';
    resolved_status := 'pending';
  else
    -- 'admin' or any invalid value is downgraded strictly to 'student'.
    resolved_role := 'student';
    resolved_status := 'approved';
  end if;

  resolved_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if resolved_name is null then
    resolved_name := split_part(coalesce(new.email, 'utilisateur'), '@', 1);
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
    case when resolved_role = 'teacher' then nullif(trim(coalesce(new.raw_user_meta_data ->> 'subject', '')), '') else null end,
    case when resolved_role = 'student' then nullif(trim(coalesce(new.raw_user_meta_data ->> 'grade_level', '')), '') else null end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Classes & Groups + Memberships
-- -----------------------------------------------------------------------------
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  grade_level text,
  subject text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, name)
);

create index idx_classes_teacher on public.classes (teacher_id);

create trigger trg_classes_updated_at
  before update on public.classes
  for each row execute function public.set_updated_at();

create table public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (class_id, student_id)
);

create index idx_class_members_student on public.class_members (student_id);
create index idx_class_members_class on public.class_members (class_id);

-- Ensure only student accounts can be added to class_members.
create or replace function public.validate_class_member_role()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  member_role public.user_role;
begin
  select role into member_role from public.profiles where id = new.student_id;
  if member_role is distinct from 'student' then
    raise exception 'Only student profiles can be added to a class or group.';
  end if;
  return new;
end;
$$;

create trigger trg_class_members_validate_role
  before insert or update on public.class_members
  for each row execute function public.validate_class_member_role();

-- -----------------------------------------------------------------------------
-- Questions & Choices (teacher-owned bank + optional shared library flag)
-- -----------------------------------------------------------------------------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  prompt text not null check (char_length(trim(prompt)) > 0),
  subject text not null check (char_length(trim(subject)) > 0),
  difficulty public.question_difficulty not null default 'moyen',
  points integer not null default 1 check (points > 0),
  source public.question_source not null default 'manuelle',
  explanation text,
  is_library boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_questions_teacher on public.questions (teacher_id);
create index idx_questions_subject_difficulty on public.questions (subject, difficulty);
create index idx_questions_library on public.questions (is_library) where is_library = true;

create trigger trg_questions_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create table public.question_choices (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  position smallint not null check (position >= 0),
  label text not null check (char_length(trim(label)) > 0),
  is_correct boolean not null default false,
  unique (question_id, position)
);

create index idx_question_choices_question on public.question_choices (question_id);
-- Exactly one correct choice per question (enforced when marking correct).
create unique index idx_question_choices_one_correct
  on public.question_choices (question_id)
  where is_correct = true;

-- -----------------------------------------------------------------------------
-- Quizzes (single canonical table for Révision, Devoir, and Test)
-- -----------------------------------------------------------------------------
create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  subject text not null check (char_length(trim(subject)) > 0),
  grade_level text not null check (char_length(trim(grade_level)) > 0),
  assessment_type public.assessment_type not null,
  status public.quiz_status not null default 'draft',

  -- Scoring & attempt options
  points_per_question_default integer not null default 2 check (points_per_question_default > 0),
  passing_score_percent integer not null default 50 check (passing_score_percent between 0 and 100),
  max_attempts integer not null default 1 check (max_attempts >= 1),
  show_correction boolean not null default true,
  shuffle_questions boolean not null default false,

  -- Devoir settings (must be NULL for revision and test)
  available_from timestamptz,
  deadline_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds > 0),

  -- Test settings (fixed 15 min waiting room, 3s countdown, 25s per question)
  scheduled_start_at timestamptz,
  early_open_minutes integer check (early_open_minutes is null or early_open_minutes = 15),
  countdown_seconds integer check (countdown_seconds is null or countdown_seconds = 3),
  question_duration_seconds integer check (question_duration_seconds is null or question_duration_seconds = 25),

  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint chk_quiz_type_settings check (
    (
      assessment_type = 'revision'
      and available_from is null
      and deadline_at is null
      and duration_seconds is null
      and scheduled_start_at is null
      and early_open_minutes is null
      and countdown_seconds is null
      and question_duration_seconds is null
    )
    or (
      assessment_type = 'devoir'
      and (
        status = 'draft'
        or (
          available_from is not null
          and deadline_at is not null
          and available_from < deadline_at
          and duration_seconds is not null
          and duration_seconds > 0
        )
      )
      and (available_from is null or deadline_at is null or available_from < deadline_at)
      and scheduled_start_at is null
      and early_open_minutes is null
      and countdown_seconds is null
      and question_duration_seconds is null
    )
    or (
      assessment_type = 'test'
      and (status = 'draft' or scheduled_start_at is not null)
      and early_open_minutes = 15
      and countdown_seconds = 3
      and question_duration_seconds = 25
      and max_attempts = 1
      and available_from is null
      and deadline_at is null
      and duration_seconds is null
    )
  )
);

create index idx_quizzes_teacher on public.quizzes (teacher_id, status);
create index idx_quizzes_status_type on public.quizzes (status, assessment_type);
create index idx_quizzes_scheduled_start on public.quizzes (scheduled_start_at)
  where assessment_type = 'test' and status = 'published';

create trigger trg_quizzes_updated_at
  before update on public.quizzes
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Quiz ↔ Questions junction
-- -----------------------------------------------------------------------------
create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete restrict,
  position integer not null check (position >= 0),
  points integer not null check (points > 0),
  unique (quiz_id, question_id),
  unique (quiz_id, position)
);

create index idx_quiz_questions_quiz on public.quiz_questions (quiz_id, position);
create index idx_quiz_questions_question on public.quiz_questions (question_id);

-- -----------------------------------------------------------------------------
-- Quiz Assignments (individual student OR class/group; forbidden on Révision)
-- -----------------------------------------------------------------------------
create table public.quiz_assignments (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  student_id uuid references public.profiles (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  constraint chk_assignment_single_target check ((student_id is not null) <> (class_id is not null))
);

create unique index idx_quiz_assignments_unique_student
  on public.quiz_assignments (quiz_id, student_id)
  where student_id is not null;

create unique index idx_quiz_assignments_unique_class
  on public.quiz_assignments (quiz_id, class_id)
  where class_id is not null;

create index idx_quiz_assignments_student on public.quiz_assignments (student_id)
  where student_id is not null;
create index idx_quiz_assignments_class on public.quiz_assignments (class_id)
  where class_id is not null;

create or replace function public.validate_quiz_assignment()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  q_type public.assessment_type;
  target_role public.user_role;
begin
  select assessment_type into q_type from public.quizzes where id = new.quiz_id;
  if q_type = 'revision' then
    raise exception 'Revision assessments are open to all students and cannot have selected recipients.';
  end if;

  if new.student_id is not null then
    select role into target_role from public.profiles where id = new.student_id;
    if target_role is distinct from 'student' then
      raise exception 'Only student profiles can be assigned directly to a quiz.';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_quiz_assignments_validate
  before insert or update on public.quiz_assignments
  for each row execute function public.validate_quiz_assignment();

-- -----------------------------------------------------------------------------
-- Attempts & Answers
-- -----------------------------------------------------------------------------
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  attempt_number integer not null default 1 check (attempt_number >= 1),
  status public.attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  submitted_at timestamptz,
  expired_at timestamptz,
  question_order uuid[] not null default '{}',

  -- Populated ONLY when status = 'submitted' (never on 'expired' Devoir attempts)
  correct_count integer check (correct_count is null or correct_count >= 0),
  incorrect_count integer check (incorrect_count is null or incorrect_count >= 0),
  unanswered_count integer check (unanswered_count is null or unanswered_count >= 0),
  earned_points integer check (earned_points is null or earned_points >= 0),
  total_points integer check (total_points is null or total_points >= 0),
  score_percent integer check (score_percent is null or score_percent between 0 and 100),
  duration_elapsed_seconds integer check (duration_elapsed_seconds is null or duration_elapsed_seconds >= 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quiz_id, student_id, attempt_number)
);

create index idx_attempts_quiz_student on public.attempts (quiz_id, student_id);
create index idx_attempts_student_status on public.attempts (student_id, status, submitted_at desc);
create index idx_attempts_quiz_status on public.attempts (quiz_id, status);
create unique index idx_attempts_one_in_progress
  on public.attempts (quiz_id, student_id)
  where status = 'in_progress';

create trigger trg_attempts_updated_at
  before update on public.attempts
  for each row execute function public.set_updated_at();

create table public.attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  selected_choice_id uuid references public.question_choices (id) on delete set null,
  is_correct boolean,
  earned_points integer check (earned_points is null or earned_points >= 0),
  answered_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index idx_attempt_answers_attempt on public.attempt_answers (attempt_id);
create index idx_attempt_answers_question on public.attempt_answers (question_id);

-- -----------------------------------------------------------------------------
-- SmartGuard Events (neutral metadata only — no clipboard, answers, or PII)
-- -----------------------------------------------------------------------------
create table public.smartguard_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  client_event_id text not null check (char_length(trim(client_event_id)) > 0),
  event_type public.smartguard_event_type not null,
  category public.smartguard_category not null,
  outcome public.smartguard_outcome not null,
  quiz_stage public.smartguard_stage not null,
  elapsed_quiz_seconds integer not null check (elapsed_quiz_seconds >= 0),
  occurred_at timestamptz not null default now(),
  unique (attempt_id, client_event_id)
);

create index idx_smartguard_events_attempt on public.smartguard_events (attempt_id, occurred_at desc);
