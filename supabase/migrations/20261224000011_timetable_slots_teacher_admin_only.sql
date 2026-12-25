-- Migration 000011: Restrict timetable_slots strictly to Admin and Approved Assigned Teachers
-- Students have no timetable UI and must not read or write timetable_slots.

revoke all on public.timetable_slots from anon;

drop policy if exists timetable_slots_student_read on public.timetable_slots;

drop policy if exists timetable_slots_teacher_manage on public.timetable_slots;
create policy timetable_slots_teacher_manage
  on public.timetable_slots
  for all
  to authenticated
  using (
    public.is_approved_teacher()
    and (
      exists (
        select 1
        from public.class_teachers ct
        where ct.class_id = timetable_slots.class_id
          and ct.teacher_id = auth.uid()
      )
      or exists (
        select 1
        from public.classes c
        where c.id = timetable_slots.class_id
          and c.teacher_id = auth.uid()
      )
    )
  )
  with check (
    public.is_approved_teacher()
    and (
      exists (
        select 1
        from public.class_teachers ct
        where ct.class_id = timetable_slots.class_id
          and ct.teacher_id = auth.uid()
      )
      or exists (
        select 1
        from public.classes c
        where c.id = timetable_slots.class_id
          and c.teacher_id = auth.uid()
      )
    )
  );
