import { getSupabaseClient } from "@/lib/supabase/client";

export type TimetableSlotType = "test" | "devoir";

export interface TimetableSlotRow {
  id: string;
  class_id: string;
  teacher_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  subject: string;
  teacher_name: string;
  slot_type: TimetableSlotType;
  created_at: string;
  updated_at: string;
}

export interface LiveTestScheduleRow {
  id: string;
  class_id: string;
  title: string;
  subject: string;
  status: "draft" | "published" | "archived";
  scheduled_start_at: string;
  duration_minutes: number;
}

export interface ClassScheduleData {
  slots: TimetableSlotRow[];
  liveTests: LiveTestScheduleRow[];
}

export async function listClassesTimetable(
  classIds: string[],
): Promise<Record<string, ClassScheduleData>> {
  const result: Record<string, ClassScheduleData> = {};
  for (const id of classIds) {
    result[id] = { slots: [], liveTests: [] };
  }
  if (classIds.length === 0) return result;

  const supabase = getSupabaseClient();

  const [slotsRes, assignRes] = await Promise.all([
    supabase
      .from("timetable_slots")
      .select("*")
      .in("class_id", classIds)
      .order("day_of_week", { ascending: true })
      .order("start_time", { ascending: true }),
    supabase.from("quiz_assignments").select("class_id, quiz_id").in("class_id", classIds),
  ]);

  if (slotsRes.error) throw slotsRes.error;
  if (assignRes.error) throw assignRes.error;

  for (const slot of (slotsRes.data ?? []) as TimetableSlotRow[]) {
    result[slot.class_id]?.slots.push(slot);
  }

  const assignments = (assignRes.data ?? []).filter(
    (a): a is { class_id: string; quiz_id: string } => Boolean(a.class_id),
  );
  const quizIds = Array.from(new Set(assignments.map((a) => a.quiz_id)));

  if (quizIds.length > 0) {
    const { data: quizzes, error: qErr } = await supabase
      .from("quizzes")
      .select("id, title, subject, assessment_type, status, scheduled_start_at, duration_seconds")
      .in("id", quizIds)
      .eq("assessment_type", "test")
      .not("scheduled_start_at", "is", null);

    if (qErr) throw qErr;

    const quizMap = new Map((quizzes ?? []).map((q) => [q.id, q]));
    for (const a of assignments) {
      const q = quizMap.get(a.quiz_id);
      if (!q || !q.scheduled_start_at) continue;
      result[a.class_id]?.liveTests.push({
        id: q.id,
        class_id: a.class_id,
        title: q.title,
        subject: q.subject,
        status: q.status,
        scheduled_start_at: q.scheduled_start_at,
        duration_minutes: Math.max(5, Math.round((q.duration_seconds ?? 1500) / 60)),
      });
    }
  }

  return result;
}

export async function createTimetableSlot(input: {
  classId: string;
  teacherId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  slotType: TimetableSlotType;
}): Promise<TimetableSlotRow> {
  if (input.endTime <= input.startTime) {
    throw new Error("L’heure de fin doit être postérieure à l’heure de début.");
  }
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("timetable_slots")
    .insert({
      class_id: input.classId,
      teacher_id: input.teacherId,
      day_of_week: input.dayOfWeek,
      start_time: input.startTime,
      end_time: input.endTime,
      subject: input.subject.trim(),
      teacher_name: input.teacherName.trim(),
      slot_type: input.slotType,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data as TimetableSlotRow;
}

export async function updateTimetableSlot(
  slotId: string,
  input: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subject: string;
    teacherName: string;
    slotType: TimetableSlotType;
  },
): Promise<TimetableSlotRow> {
  if (input.endTime <= input.startTime) {
    throw new Error("L’heure de fin doit être postérieure à l’heure de début.");
  }
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("timetable_slots")
    .update({
      day_of_week: input.dayOfWeek,
      start_time: input.startTime,
      end_time: input.endTime,
      subject: input.subject.trim(),
      teacher_name: input.teacherName.trim(),
      slot_type: input.slotType,
    })
    .eq("id", slotId)
    .select("*")
    .single();

  if (error) throw error;
  return data as TimetableSlotRow;
}

export async function deleteTimetableSlot(slotId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("timetable_slots").delete().eq("id", slotId);
  if (error) throw error;
}

export async function removeLiveTestFromClassTimetable(
  quizId: string,
  classId: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("quiz_assignments")
    .delete()
    .eq("quiz_id", quizId)
    .eq("class_id", classId);
  if (error) throw error;
}
