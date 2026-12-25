-- Migration 000014: Fix infinite RLS recursion on public.quizzes
-- Root cause: quizzes_student_read_attempted queried public.attempts directly,
-- while attempts_teacher_read_own_quizzes queries public.quizzes, causing a cycle.
-- Fix: wrap the attempts lookup in a SECURITY DEFINER helper function.

create or replace function public.is_student_attempted_quiz(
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
    from public.attempts a
    where a.quiz_id = p_quiz_id
      and a.student_id = p_student_id
  );
$$;

revoke all on function public.is_student_attempted_quiz(uuid, uuid) from public, anon;
grant execute on function public.is_student_attempted_quiz(uuid, uuid) to authenticated;

drop policy if exists quizzes_student_read_attempted on public.quizzes;
create policy quizzes_student_read_attempted
  on public.quizzes
  for select
  to authenticated
  using (
    public.is_student()
    and public.is_student_attempted_quiz(id, (select auth.uid()))
  );
