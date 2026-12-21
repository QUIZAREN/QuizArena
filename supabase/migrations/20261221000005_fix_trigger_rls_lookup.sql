-- =============================================================================
-- QuizArena — Fix Trigger Functions Reading RLS-Protected Profiles
-- PostgreSQL / Supabase Migration 000005
-- =============================================================================

create or replace function public.validate_class_member_role()
returns trigger
language plpgsql
security definer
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

revoke all on function public.validate_class_member_role() from public, anon, authenticated;

create or replace function public.validate_quiz_assignment()
returns trigger
language plpgsql
security definer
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

revoke all on function public.validate_quiz_assignment() from public, anon, authenticated;
