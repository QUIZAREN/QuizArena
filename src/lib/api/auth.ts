import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AccountStatus,
  ProfileRow,
  TeacherSubjectRow,
  TeacherSubjectStatus,
} from "@/lib/supabase/database.types";

export async function getCurrentProfile(userId: string): Promise<ProfileRow | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateOwnProfile(
  userId: string,
  patch: { full_name: string },
): Promise<ProfileRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name: patch.full_name.trim(),
    })
    .eq("id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email: string, password: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  fullName: string;
  role: "student" | "teacher";
  subject?: string;
  subjects?: string[];
  gradeLevel?: string;
}) {
  const supabase = getSupabaseClient();
  const cleanSubjects = Array.from(
    new Set(
      (params.subjects ?? (params.subject ? [params.subject] : []))
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim().toLowerCase(),
    password: params.password,
    options: {
      data: {
        full_name: params.fullName.trim(),
        role: params.role,
        ...(params.role === "teacher" && cleanSubjects.length > 0
          ? { subject: cleanSubjects[0], subjects: cleanSubjects }
          : {}),
        ...(params.role === "student" && params.gradeLevel
          ? { grade_level: params.gradeLevel }
          : {}),
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function requestPasswordReset(email: string) {
  const supabase = getSupabaseClient();
  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/connexion/eleve` : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    redirectTo ? { redirectTo } : undefined,
  );
  if (error) throw error;
}

export async function listTeacherAccounts(): Promise<ProfileRow[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("role", "teacher")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function reviewTeacherAccount(
  teacherId: string,
  decision: AccountStatus,
): Promise<ProfileRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("review_teacher_account", {
    p_teacher_id: teacherId,
    p_decision: decision,
  });
  if (error) throw error;
  return data;
}

export async function listTeacherSubjects(teacherId?: string): Promise<TeacherSubjectRow[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("teacher_subjects")
    .select("*")
    .order("created_at", { ascending: true });
  if (teacherId) query = query.eq("teacher_id", teacherId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as TeacherSubjectRow[];
}

export async function upsertTeacherSubjectStatus(
  teacherId: string,
  subject: string,
  status: TeacherSubjectStatus,
  adminId?: string,
): Promise<TeacherSubjectRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("teacher_subjects")
    .upsert(
      {
        teacher_id: teacherId,
        subject: subject.trim(),
        status,
        approved_by: status === "approved" ? (adminId ?? null) : null,
        approved_at: status === "approved" ? new Date().toISOString() : null,
      },
      { onConflict: "teacher_id,subject" },
    )
    .select("*")
    .single();
  if (error) throw error;
  return data as TeacherSubjectRow;
}

export async function removeTeacherSubject(subjectRowId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("teacher_subjects").delete().eq("id", subjectRowId);
  if (error) throw error;
}
