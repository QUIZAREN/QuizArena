-- =============================================================================
-- QuizArena — Allow Server-Side Earned Points Update via Trusted Local GUC
-- PostgreSQL / Supabase Migration 000006
-- =============================================================================

create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trusted_points boolean := coalesce(current_setting('quizarena.trusted_points_update', true), '') = 'true';
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: role cannot be modified.';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Forbidden: account status cannot be modified.';
    end if;
    if new.total_earned_points is distinct from old.total_earned_points and not v_trusted_points then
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

revoke all on function public.prevent_profile_privilege_escalation() from public, anon, authenticated;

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

  perform set_config('quizarena.trusted_points_update', 'true', true);

  update public.profiles
     set total_earned_points = v_total
   where id = p_student_id;

  return v_total;
end;
$$;

revoke all on function public.recompute_student_points(uuid) from public, anon, authenticated;
