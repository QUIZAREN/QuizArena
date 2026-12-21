import { getSupabaseClient } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/supabase/database.types";

export interface ClassWithMembers extends ClassRow {
  members: {
    membership_id: string;
    student_id: string;
    full_name: string;
    email: string;
    grade_level: string | null;
    joined_at: string;
  }[];
}

export interface StudentSummaryOption {
  id: string;
  email: string;
  full_name: string;
  grade_level: string | null;
}

export async function listTeacherClasses(teacherId: string): Promise<ClassWithMembers[]> {
  const supabase = getSupabaseClient();
  const { data: classes, error } = await supabase
    .from("classes")
    .select("*")
    .eq("teacher_id", teacherId)
    .order("name", { ascending: true });
  if (error) throw error;

  const classList = classes ?? [];
  if (classList.length === 0) return [];

  const classIds = classList.map((c) => c.id);
  const { data: memberships, error: memErr } = await supabase
    .from("class_members")
    .select("*")
    .in("class_id", classIds);
  if (memErr) throw memErr;

  const studentIds = Array.from(new Set((memberships ?? []).map((m) => m.student_id)));
  const profilesMap = new Map<
    string,
    { id: string; full_name: string; email: string; grade_level: string | null }
  >();

  if (studentIds.length > 0) {
    const { data: profiles, error: pErr } = await supabase
      .from("profiles")
      .select("id, full_name, email, grade_level")
      .in("id", studentIds);
    if (pErr) throw pErr;
    for (const p of profiles ?? []) profilesMap.set(p.id, p);
  }

  return classList.map((cls) => ({
    ...cls,
    members: (memberships ?? [])
      .filter((m) => m.class_id === cls.id)
      .map((m) => {
        const p = profilesMap.get(m.student_id);
        return {
          membership_id: m.id,
          student_id: m.student_id,
          full_name: p?.full_name ?? "Élève",
          email: p?.email ?? "",
          grade_level: p?.grade_level ?? null,
          joined_at: m.joined_at,
        };
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")),
  }));
}

export async function createClass(input: {
  teacherId: string;
  name: string;
  gradeLevel?: string;
  subject?: string;
  description?: string;
}): Promise<ClassRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("classes")
    .insert({
      teacher_id: input.teacherId,
      name: input.name.trim(),
      grade_level: input.gradeLevel?.trim() || null,
      subject: input.subject?.trim() || null,
      description: input.description?.trim() || null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteClass(classId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("classes").delete().eq("id", classId);
  if (error) throw error;
}

export async function addStudentToClass(classId: string, studentId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("class_members")
    .insert({ class_id: classId, student_id: studentId });
  if (error) throw error;
}

export async function removeStudentFromClass(membershipId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("class_members").delete().eq("id", membershipId);
  if (error) throw error;
}

export async function searchStudentsForTeacher(query = ""): Promise<StudentSummaryOption[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("search_students_for_teacher", { p_query: query });
  if (error) throw error;
  return data ?? [];
}
