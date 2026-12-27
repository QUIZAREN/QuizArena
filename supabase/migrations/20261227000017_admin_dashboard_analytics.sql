-- Migration 000017: Real-Time Admin Dashboard Analytics RPC
-- Computes all platform KPIs, registration trends, class distribution,
-- assessment distribution, and platform activity trends directly from Supabase.

create or replace function public.get_admin_dashboard_stats(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(7, least(365, coalesce(p_days, 30)));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_totals jsonb;
  v_reg_trends jsonb;
  v_act_trends jsonb;
  v_students_by_class jsonb;
  v_assessments_by_type jsonb;
  v_teacher_stats jsonb;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: admin access required.';
  end if;

  select jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'active_students', (select count(*) from public.profiles where role = 'student' and account_status = 'approved'),
    'approved_teachers', (select count(*) from public.profiles where role = 'teacher' and account_status = 'approved'),
    'pending_teachers', (select count(*) from public.profiles where role = 'teacher' and account_status = 'pending'),
    'total_classes', (select count(*) from public.classes),
    'total_subjects', (
      select count(distinct subj)
      from (
        select nullif(trim(subject), '') as subj from public.teacher_subjects
        union
        select nullif(trim(subject), '') as subj from public.teacher_class_subjects
        union
        select nullif(trim(subject), '') as subj from public.classes
        union
        select nullif(trim(subject), '') as subj from public.quizzes
      ) s
      where subj is not null
    ),
    'total_assessments', (select count(*) from public.quizzes),
    'completed_attempts', (select count(*) from public.attempts where status = 'submitted'),
    'expired_attempts', (select count(*) from public.attempts where status = 'expired'),
    'in_progress_attempts', (select count(*) from public.attempts where status = 'in_progress'),
    'avg_student_score', coalesce((select round(avg(score_percent)) from public.attempts where status = 'submitted' and score_percent is not null), 0),
    'open_conversations', (select count(*) from public.conversations where status in ('open', 'pending')),
    'unread_messages', (select count(*) from public.messages where is_read_by_admin = false)
  ) into v_totals;

  select coalesce(jsonb_agg(row_obj order by day_key), '[]'::jsonb)
  into v_reg_trends
  from (
    select
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day_key,
      jsonb_build_object(
        'date', to_char(created_at at time zone 'UTC', 'YYYY-MM-DD'),
        'students', count(*) filter (where role = 'student'),
        'teachers', count(*) filter (where role = 'teacher'),
        'total', count(*)
      ) as row_obj
    from public.profiles
    where created_at >= v_since
    group by to_char(created_at at time zone 'UTC', 'YYYY-MM-DD')
  ) t;

  select coalesce(jsonb_agg(row_obj order by day_key), '[]'::jsonb)
  into v_act_trends
  from (
    select
      d.day_key,
      jsonb_build_object(
        'date', d.day_key,
        'attempts', coalesce(a.cnt, 0),
        'quizzes', coalesce(q.cnt, 0)
      ) as row_obj
    from (
      select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day_key
      from public.attempts
      where created_at >= v_since
      union
      select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day_key
      from public.quizzes
      where created_at >= v_since
    ) d
    left join (
      select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day_key, count(*) as cnt
      from public.attempts
      where created_at >= v_since
      group by to_char(created_at at time zone 'UTC', 'YYYY-MM-DD')
    ) a on a.day_key = d.day_key
    left join (
      select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day_key, count(*) as cnt
      from public.quizzes
      where created_at >= v_since
      group by to_char(created_at at time zone 'UTC', 'YYYY-MM-DD')
    ) q on q.day_key = d.day_key
  ) t;

  select coalesce(jsonb_agg(row_obj order by class_name), '[]'::jsonb)
  into v_students_by_class
  from (
    select
      c.name as class_name,
      jsonb_build_object(
        'class_id', c.id,
        'name', c.name,
        'student_count', count(distinct cm.student_id),
        'teacher_count', count(distinct ct.teacher_id)
      ) as row_obj
    from public.classes c
    left join public.class_members cm on cm.class_id = c.id
    left join public.class_teachers ct on ct.class_id = c.id
    group by c.id, c.name
  ) t;

  select coalesce(jsonb_agg(row_obj), '[]'::jsonb)
  into v_assessments_by_type
  from (
    select
      jsonb_build_object(
        'type', t.assessment_type,
        'count', count(q.id)
      ) as row_obj
    from (values ('revision'::public.assessment_type), ('devoir'::public.assessment_type), ('test'::public.assessment_type)) as t(assessment_type)
    left join public.quizzes q on q.assessment_type = t.assessment_type
    group by t.assessment_type
  ) s;

  select coalesce(jsonb_agg(row_obj order by quiz_cnt desc, teacher_name asc), '[]'::jsonb)
  into v_teacher_stats
  from (
    select
      p.full_name as teacher_name,
      count(distinct q.id) as quiz_cnt,
      jsonb_build_object(
        'teacher_id', p.id,
        'full_name', p.full_name,
        'quiz_count', count(distinct q.id),
        'submitted_attempts', count(distinct a.id) filter (where a.status = 'submitted'),
        'class_count', count(distinct ct.class_id)
      ) as row_obj
    from public.profiles p
    left join public.quizzes q on q.teacher_id = p.id
    left join public.attempts a on a.quiz_id = q.id
    left join public.class_teachers ct on ct.teacher_id = p.id
    where p.role = 'teacher'
      and p.account_status = 'approved'
    group by p.id, p.full_name
  ) t;

  return jsonb_build_object(
    'days', v_days,
    'totals', v_totals,
    'registration_trends', v_reg_trends,
    'activity_trends', v_act_trends,
    'students_by_class', v_students_by_class,
    'assessments_by_type', v_assessments_by_type,
    'teacher_stats', v_teacher_stats
  );
end;
$$;

revoke all on function public.get_admin_dashboard_stats(integer) from public, anon;
grant execute on function public.get_admin_dashboard_stats(integer) to authenticated;
