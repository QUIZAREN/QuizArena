import { getSupabaseClient } from "@/lib/supabase/client";
import type { AccountStatus, ProfileRow } from "@/lib/supabase/database.types";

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
  patch: { full_name: string; subject: string | null },
): Promise<ProfileRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name: patch.full_name.trim(),
      subject: patch.subject,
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
  gradeLevel?: string;
}) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim().toLowerCase(),
    password: params.password,
    options: {
      data: {
        full_name: params.fullName.trim(),
        role: params.role,
        ...(params.role === "teacher" && params.subject ? { subject: params.subject } : {}),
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
