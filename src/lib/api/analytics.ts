import { getSupabaseClient } from "@/lib/supabase/client";
import type { AssessmentType, AttemptStatus, ProfileRow } from "@/lib/supabase/database.types";

export interface TeacherResultRow {
  attempt_id: string;
  quiz_id: string;
  quiz_title: string;
  subject: string;
  assessment_type: AssessmentType;
  passing_score_percent: number;
  student_id: string;
  student_name: string;
  student_grade: string | null;
  status: AttemptStatus;
  score_percent: number | null;
  earned_points: number | null;
  total_points: number | null;
  correct_count: number | null;
  incorrect_count: number | null;
  unanswered_count: number | null;
  duration_elapsed_seconds: number | null;
  submitted_at: string | null;
  expired_at: string | null;
  started_at: string;
  smartguard_count: number;
  smartguard_penalized_count: number;
  smartguard_invalidated_count: number;
  has_fraud_suspicion: boolean;
}

export interface QuizAnalyticsPayload {
  quiz_id: string;
  title: string;
  assessment_type: AssessmentType;
  submitted_count: number;
  expired_count: number;
  in_progress_count: number;
  average_score: number;
  pass_rate: number;
  distribution: {
    label: string;
    min_percent: number;
    max_percent: number;
    count: number;
  }[];
  question_stats: {
    question_id: string;
    position: number;
    prompt: string;
    points: number;
    total_attempts: number;
    correct_count: number;
    incorrect_count: number;
    unanswered_count: number;
    error_rate: number;
  }[];
}

export interface QuizMonitoringPayload {
  server_now: string;
  quiz_id: string;
  title: string;
  assessment_type: AssessmentType;
  status: string;
  available_from: string | null;
  deadline_at: string | null;
  scheduled_start_at: string | null;
  students: {
    student_id: string;
    full_name: string;
    grade_level: string | null;
    attempt_id: string | null;
    status: AttemptStatus | "not_started";
    started_at: string | null;
    expires_at: string | null;
    submitted_at: string | null;
    expired_at: string | null;
    score_percent: number | null;
    earned_points: number | null;
    total_points: number | null;
    answered_count: number;
    smartguard_preventive_count: number;
    smartguard_behavioral_count: number;
  }[];
}

export interface LeaderboardRow {
  rank: number;
  student_id: string;
  full_name: string;
  total_earned_points: number;
  level: number;
  average_score: number;
  submitted_count: number;
  is_current_user: boolean;
}

export interface StudentAttemptHistoryRow {
  attempt_id: string;
  quiz_id: string;
  quiz_title: string;
  subject: string;
  assessment_type: AssessmentType;
  show_correction: boolean;
  status: AttemptStatus;
  score_percent: number | null;
  earned_points: number | null;
  total_points: number | null;
  correct_count: number | null;
  incorrect_count: number | null;
  unanswered_count: number | null;
  duration_elapsed_seconds: number | null;
  submitted_at: string | null;
  expired_at: string | null;
  started_at: string;
  smartguard_penalized_count: number;
  smartguard_invalidated_count: number;
  has_fraud_suspicion: boolean;
}

export async function listTeacherResults(teacherId: string): Promise<TeacherResultRow[]> {
  const supabase = getSupabaseClient();
  const { data: quizzes, error: qErr } = await supabase
    .from("quizzes")
    .select("id, title, subject, assessment_type, passing_score_percent")
    .eq("teacher_id", teacherId);
  if (qErr) throw qErr;

  const quizList = quizzes ?? [];
  if (quizList.length === 0) return [];
  const quizMap = new Map(quizList.map((q) => [q.id, q]));

  const { data: attempts, error: aErr } = await supabase
    .from("attempts")
    .select("*")
    .in(
      "quiz_id",
      quizList.map((q) => q.id),
    )
    .in("status", ["submitted", "expired"])
    .order("updated_at", { ascending: false });
  if (aErr) throw aErr;

  const attemptList = attempts ?? [];
  if (attemptList.length === 0) return [];

  const studentIds = Array.from(new Set(attemptList.map((a) => a.student_id)));
  const attemptIds = attemptList.map((a) => a.id);

  const [profilesRes, sgRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, grade_level").in("id", studentIds),
    supabase.from("smartguard_events").select("attempt_id").in("attempt_id", attemptIds),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  if (sgRes.error) throw sgRes.error;

  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
  const sgCounts = new Map<string, number>();
  for (const ev of sgRes.data ?? []) {
    sgCounts.set(ev.attempt_id, (sgCounts.get(ev.attempt_id) ?? 0) + 1);
  }

  return attemptList.map((a) => {
    const q = quizMap.get(a.quiz_id);
    const s = profileMap.get(a.student_id);
    return {
      attempt_id: a.id,
      quiz_id: a.quiz_id,
      quiz_title: q?.title ?? "Quiz",
      subject: q?.subject ?? "—",
      assessment_type: q?.assessment_type ?? "revision",
      passing_score_percent: q?.passing_score_percent ?? 50,
      student_id: a.student_id,
      student_name: s?.full_name ?? "Élève",
      student_grade: s?.grade_level ?? null,
      status: a.status,
      score_percent: a.score_percent,
      earned_points: a.earned_points,
      total_points: a.total_points,
      correct_count: a.correct_count,
      incorrect_count: a.incorrect_count,
      unanswered_count: a.unanswered_count,
      duration_elapsed_seconds: a.duration_elapsed_seconds,
      submitted_at: a.submitted_at,
      expired_at: a.expired_at,
      started_at: a.started_at,
      smartguard_count: sgCounts.get(a.id) ?? 0,
      smartguard_penalized_count: a.smartguard_penalized_count ?? 0,
      smartguard_invalidated_count: a.smartguard_invalidated_count ?? 0,
      has_fraud_suspicion: a.has_fraud_suspicion ?? false,
    };
  });
}

export async function getQuizAnalytics(quizId: string): Promise<QuizAnalyticsPayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("get_quiz_analytics", { p_quiz_id: quizId });
  if (error) throw error;
  return data as QuizAnalyticsPayload;
}

export async function getQuizMonitoring(quizId: string): Promise<QuizMonitoringPayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("get_quiz_monitoring", { p_quiz_id: quizId });
  if (error) throw error;
  return data as QuizMonitoringPayload;
}

export async function getLeaderboard(classId?: string | null): Promise<LeaderboardRow[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("get_leaderboard", {
    p_class_id: classId ?? null,
  });
  if (error) throw error;
  return data ?? [];
}

export async function listStudentHistory(studentId: string): Promise<StudentAttemptHistoryRow[]> {
  const supabase = getSupabaseClient();
  const { data: attempts, error } = await supabase
    .from("attempts")
    .select("*")
    .eq("student_id", studentId)
    .in("status", ["submitted", "expired"])
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const list = attempts ?? [];
  if (list.length === 0) return [];

  const quizIds = Array.from(new Set(list.map((a) => a.quiz_id)));
  const { data: quizzes, error: qErr } = await supabase
    .from("quizzes")
    .select("id, title, subject, assessment_type, show_correction")
    .in("id", quizIds);
  if (qErr) throw qErr;

  const qMap = new Map((quizzes ?? []).map((q) => [q.id, q]));

  return list.map((a) => {
    const q = qMap.get(a.quiz_id);
    return {
      attempt_id: a.id,
      quiz_id: a.quiz_id,
      quiz_title: q?.title ?? "Quiz",
      subject: q?.subject ?? "—",
      assessment_type: q?.assessment_type ?? "revision",
      show_correction: q?.show_correction ?? false,
      status: a.status,
      score_percent: a.score_percent,
      earned_points: a.earned_points,
      total_points: a.total_points,
      correct_count: a.correct_count,
      incorrect_count: a.incorrect_count,
      unanswered_count: a.unanswered_count,
      duration_elapsed_seconds: a.duration_elapsed_seconds,
      submitted_at: a.submitted_at,
      expired_at: a.expired_at,
      started_at: a.started_at,
      smartguard_penalized_count: a.smartguard_penalized_count ?? 0,
      smartguard_invalidated_count: a.smartguard_invalidated_count ?? 0,
      has_fraud_suspicion: a.has_fraud_suspicion ?? false,
    };
  });
}

export async function getTeacherStudentDetail(
  teacherId: string,
  studentId: string,
): Promise<{
  profile: ProfileRow | null;
  attempts: TeacherResultRow[];
}> {
  const supabase = getSupabaseClient();
  const [profileRes, allResults] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", studentId).maybeSingle(),
    listTeacherResults(teacherId),
  ]);
  if (profileRes.error) throw profileRes.error;
  return {
    profile: profileRes.data,
    attempts: allResults.filter((r) => r.student_id === studentId),
  };
}
