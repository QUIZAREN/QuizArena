import { getSupabaseClient } from "@/lib/supabase/client";
import type { AccountStatus, ClassRow } from "@/lib/supabase/database.types";

export interface ClassTeacherSummary {
  assignment_id: string;
  teacher_id: string;
  full_name: string;
  email: string;
  subject: string | null;
  account_status: AccountStatus;
  assigned_at: string;
}

export interface ClassMemberSummary {
  membership_id: string;
  student_id: string;
  full_name: string;
  email: string;
  grade_level: string | null;
  joined_at: string;
}

export interface ClassWithMembers extends ClassRow {
  members: ClassMemberSummary[];
}

export interface ClassTeacherSubjectAssignment {
  id: string;
  class_id: string;
  class_name: string;
  grade_level: string | null;
  teacher_id: string;
  teacher_name: string;
  teacher_email: string;
  subject: string;
  assigned_at: string;
}

export interface AdminClassDetail extends ClassWithMembers {
  teachers: ClassTeacherSummary[];
  subjectAssignments: ClassTeacherSubjectAssignment[];
}

export interface StudentSummaryOption {
  id: string;
  email: string;
  full_name: string;
  grade_level: string | null;
}

export interface TeacherSummaryOption {
  id: string;
  email: string;
  full_name: string;
  subject: string | null;
  account_status: AccountStatus;
}

async function hydrateClassesWithMembers(classList: ClassRow[]): Promise<ClassWithMembers[]> {
  if (classList.length === 0) return [];
  const supabase = getSupabaseClient();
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

/**
 * Lists classes assigned to a teacher (read-only).
 * RLS (`classes_teacher_read_assigned`) filters to classes in `class_teachers` or legacy `teacher_id`.
 */
export async function listTeacherClasses(_teacherId: string): Promise<ClassWithMembers[]> {
  const supabase = getSupabaseClient();
  const { data: classes, error } = await supabase
    .from("classes")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw error;

  return hydrateClassesWithMembers(classes ?? []);
}

export async function listAdminClasses(): Promise<AdminClassDetail[]> {
  const supabase = getSupabaseClient();
  const { data: classes, error } = await supabase
    .from("classes")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw error;

  const classList = classes ?? [];
  if (classList.length === 0) return [];

  const withMembers = await hydrateClassesWithMembers(classList);
  const classIds = classList.map((c) => c.id);

  const [teacherLinksRes, subjectLinksRes] = await Promise.all([
    supabase.from("class_teachers").select("*").in("class_id", classIds),
    supabase.from("teacher_class_subjects").select("*").in("class_id", classIds),
  ]);
  if (teacherLinksRes.error) throw teacherLinksRes.error;
  if (subjectLinksRes.error) throw subjectLinksRes.error;

  const teacherLinks = teacherLinksRes.data ?? [];
  const subjectLinks = subjectLinksRes.data ?? [];

  const teacherIds = Array.from(
    new Set([...teacherLinks.map((t) => t.teacher_id), ...subjectLinks.map((s) => s.teacher_id)]),
  );
  const teacherMap = new Map<string, TeacherSummaryOption>();

  if (teacherIds.length > 0) {
    const { data: teacherProfiles, error: tpErr } = await supabase
      .from("profiles")
      .select("id, full_name, email, subject, account_status")
      .in("id", teacherIds);
    if (tpErr) throw tpErr;
    for (const tp of teacherProfiles ?? []) teacherMap.set(tp.id, tp);
  }

  return withMembers.map((cls) => ({
    ...cls,
    teachers: teacherLinks
      .filter((t) => t.class_id === cls.id)
      .map((t) => {
        const tp = teacherMap.get(t.teacher_id);
        return {
          assignment_id: t.id,
          teacher_id: t.teacher_id,
          full_name: tp?.full_name ?? "Enseignant",
          email: tp?.email ?? "",
          subject: tp?.subject ?? null,
          account_status: tp?.account_status ?? "approved",
          assigned_at: t.assigned_at,
        };
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")),
    subjectAssignments: subjectLinks
      .filter((s) => s.class_id === cls.id)
      .map((s) => {
        const tp = teacherMap.get(s.teacher_id);
        return {
          id: s.id,
          class_id: s.class_id,
          class_name: cls.name,
          grade_level: cls.grade_level,
          teacher_id: s.teacher_id,
          teacher_name: tp?.full_name ?? "Enseignant",
          teacher_email: tp?.email ?? "",
          subject: s.subject,
          assigned_at: s.assigned_at,
        };
      })
      .sort(
        (a, b) =>
          a.teacher_name.localeCompare(b.teacher_name, "fr") ||
          a.subject.localeCompare(b.subject, "fr"),
      ),
  }));
}

export async function createAdminClass(input: {
  name: string;
  gradeLevel?: string;
  subject?: string;
  description?: string;
  teacherIds?: string[];
}): Promise<ClassRow> {
  const supabase = getSupabaseClient();
  const teacherIds = Array.from(new Set((input.teacherIds ?? []).filter(Boolean)));
  const { data, error } = await supabase
    .from("classes")
    .insert({
      teacher_id: teacherIds[0] ?? null,
      name: input.name.trim(),
      grade_level: input.gradeLevel?.trim() || null,
      subject: input.subject?.trim() || null,
      description: input.description?.trim() || null,
    })
    .select("*")
    .single();
  if (error) throw error;

  if (teacherIds.length > 0) {
    const { error: assignErr } = await supabase.from("class_teachers").insert(
      teacherIds.map((tid) => ({
        class_id: data.id,
        teacher_id: tid,
      })),
    );
    if (assignErr) throw assignErr;
  }

  return data;
}

export async function updateAdminClass(
  classId: string,
  input: {
    name: string;
    gradeLevel?: string;
    subject?: string;
    description?: string;
  },
): Promise<ClassRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("classes")
    .update({
      name: input.name.trim(),
      grade_level: input.gradeLevel?.trim() || null,
      subject: input.subject?.trim() || null,
      description: input.description?.trim() || null,
    })
    .eq("id", classId)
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

export async function assignTeacherToClass(classId: string, teacherId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("class_teachers")
    .insert({ class_id: classId, teacher_id: teacherId });
  if (error) throw error;
}

export async function removeTeacherFromClass(assignmentId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("class_teachers").delete().eq("id", assignmentId);
  if (error) throw error;
}

export async function listTeacherClassSubjectAssignments(
  teacherId: string,
): Promise<ClassTeacherSubjectAssignment[]> {
  const supabase = getSupabaseClient();
  const { data: links, error } = await supabase
    .from("teacher_class_subjects")
    .select("*")
    .eq("teacher_id", teacherId)
    .order("subject", { ascending: true });
  if (error) throw error;

  const list = links ?? [];
  if (list.length === 0) return [];

  const classIds = Array.from(new Set(list.map((l) => l.class_id)));
  const { data: classes, error: cErr } = await supabase
    .from("classes")
    .select("id, name, grade_level")
    .in("id", classIds);
  if (cErr) throw cErr;

  const classMap = new Map((classes ?? []).map((c) => [c.id, c]));
  return list.map((l) => {
    const cls = classMap.get(l.class_id);
    return {
      id: l.id,
      class_id: l.class_id,
      class_name: cls?.name ?? "Groupe",
      grade_level: cls?.grade_level ?? null,
      teacher_id: l.teacher_id,
      teacher_name: "",
      teacher_email: "",
      subject: l.subject,
      assigned_at: l.assigned_at,
    };
  });
}

export async function assignTeacherClassSubject(
  classId: string,
  teacherId: string,
  subject: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("teacher_class_subjects")
    .insert({ class_id: classId, teacher_id: teacherId, subject: subject.trim() });
  if (error) throw error;
}

export async function removeTeacherClassSubject(assignmentId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("teacher_class_subjects").delete().eq("id", assignmentId);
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

export async function listApprovedTeachersForAdmin(): Promise<TeacherSummaryOption[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, subject, account_status")
    .eq("role", "teacher")
    .eq("account_status", "approved")
    .order("full_name", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listStudentsForAdmin(query = ""): Promise<StudentSummaryOption[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, grade_level")
    .eq("role", "student")
    .eq("account_status", "approved")
    .order("full_name", { ascending: true })
    .limit(200);
  if (error) throw error;

  const q = query.trim().toLowerCase();
  const list = data ?? [];
  if (!q) return list;
  return list.filter(
    (s) =>
      s.full_name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.grade_level ?? "").toLowerCase().includes(q),
  );
}

export async function searchStudentsForTeacher(query = ""): Promise<StudentSummaryOption[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("search_students_for_teacher", { p_query: query });
  if (error) throw error;
  return data ?? [];
}
