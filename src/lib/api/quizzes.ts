import { getSupabaseClient } from "@/lib/supabase/client";
import {
  TEST_COUNTDOWN_SECONDS,
  TEST_EARLY_OPEN_MINUTES,
  TEST_QUESTION_DURATION_SECONDS,
} from "@/lib/domain/assessment";
import type {
  AssessmentType,
  AttemptStatus,
  QuizRow,
  QuizStatus,
} from "@/lib/supabase/database.types";
import type { QuestionWithChoices } from "./questions";

export interface TeacherQuizListItem extends QuizRow {
  question_count: number;
  recipient_count: number;
  submitted_count: number;
}

export interface QuizDetail {
  quiz: QuizRow;
  questions: (QuestionWithChoices & {
    quiz_question_id: string;
    position: number;
    quiz_points: number;
  })[];
  student_ids: string[];
  class_ids: string[];
}

export interface StudentQuizItem {
  id: string;
  title: string;
  description: string;
  subject: string;
  grade_level: string;
  assessment_type: AssessmentType;
  status: QuizStatus;
  question_count: number;
  total_points: number;
  max_attempts: number;
  show_correction: boolean;
  available_from: string | null;
  deadline_at: string | null;
  duration_seconds: number | null;
  scheduled_start_at: string | null;
  early_open_minutes: number | null;
  countdown_seconds: number | null;
  question_duration_seconds: number | null;
  attempts_used: number;
  in_progress_attempt_id: string | null;
  latest_attempt: {
    id: string;
    status: AttemptStatus;
    score_percent: number | null;
    earned_points: number | null;
    total_points: number | null;
    submitted_at: string | null;
    expired_at: string | null;
  } | null;
  server_now: string;
}

export async function listTeacherQuizzes(teacherId: string): Promise<TeacherQuizListItem[]> {
  const supabase = getSupabaseClient();
  const { data: quizzes, error } = await supabase
    .from("quizzes")
    .select("*")
    .eq("teacher_id", teacherId)
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const list = quizzes ?? [];
  if (list.length === 0) return [];
  const ids = list.map((q) => q.id);

  const [qqRes, assignRes, attRes] = await Promise.all([
    supabase.from("quiz_questions").select("quiz_id").in("quiz_id", ids),
    supabase.from("quiz_assignments").select("quiz_id").in("quiz_id", ids),
    supabase.from("attempts").select("quiz_id, status").in("quiz_id", ids),
  ]);
  if (qqRes.error) throw qqRes.error;
  if (assignRes.error) throw assignRes.error;
  if (attRes.error) throw attRes.error;

  return list.map((q) => ({
    ...q,
    question_count: (qqRes.data ?? []).filter((r) => r.quiz_id === q.id).length,
    recipient_count: (assignRes.data ?? []).filter((r) => r.quiz_id === q.id).length,
    submitted_count: (attRes.data ?? []).filter(
      (r) => r.quiz_id === q.id && r.status === "submitted",
    ).length,
  }));
}

export async function getTeacherQuizDetail(quizId: string): Promise<QuizDetail> {
  const supabase = getSupabaseClient();
  const { data: quiz, error } = await supabase
    .from("quizzes")
    .select("*")
    .eq("id", quizId)
    .single();
  if (error) throw error;

  const [qqRes, assignRes] = await Promise.all([
    supabase
      .from("quiz_questions")
      .select("*")
      .eq("quiz_id", quizId)
      .order("position", { ascending: true }),
    supabase.from("quiz_assignments").select("*").eq("quiz_id", quizId),
  ]);
  if (qqRes.error) throw qqRes.error;
  if (assignRes.error) throw assignRes.error;

  const qqRows = qqRes.data ?? [];
  const qIds = qqRows.map((r) => r.question_id);

  const questionsMap = new Map<string, QuestionWithChoices>();
  if (qIds.length > 0) {
    const [qRes, cRes] = await Promise.all([
      supabase.from("questions").select("*").in("id", qIds),
      supabase
        .from("question_choices")
        .select("*")
        .in("question_id", qIds)
        .order("position", { ascending: true }),
    ]);
    if (qRes.error) throw qRes.error;
    if (cRes.error) throw cRes.error;

    for (const q of qRes.data ?? []) {
      questionsMap.set(q.id, {
        ...q,
        choices: (cRes.data ?? []).filter((c) => c.question_id === q.id),
      });
    }
  }

  return {
    quiz,
    questions: qqRows
      .map((qq) => {
        const q = questionsMap.get(qq.question_id);
        if (!q) return null;
        return {
          ...q,
          quiz_question_id: qq.id,
          position: qq.position,
          quiz_points: qq.points,
        };
      })
      .filter(
        (
          item,
        ): item is QuestionWithChoices & {
          quiz_question_id: string;
          position: number;
          quiz_points: number;
        } => item !== null,
      ),
    student_ids: (assignRes.data ?? [])
      .map((a) => a.student_id)
      .filter((id): id is string => id !== null),
    class_ids: (assignRes.data ?? [])
      .map((a) => a.class_id)
      .filter((id): id is string => id !== null),
  };
}

export interface SaveQuizInput {
  quizId?: string | undefined;
  teacherId: string;
  title: string;
  description: string;
  subject: string;
  gradeLevel: string;
  assessmentType: AssessmentType;
  pointsPerQuestionDefault: number;
  passingScorePercent: number;
  maxAttempts: number;
  showCorrection: boolean;
  shuffleQuestions: boolean;
  availableFrom: string | null;
  deadlineAt: string | null;
  durationSeconds: number | null;
  scheduledStartAt: string | null;
  studentIds: string[];
  classIds: string[];
}

export async function updateQuizQuestionPoints(
  quizQuestionId: string,
  points: number,
): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("quiz_questions")
    .update({ points: Math.max(1, Math.floor(points)) })
    .eq("id", quizQuestionId)
    .select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error("Points non modifiés : vérifiez la règle UPDATE (RLS) de quiz_questions.");
  }
}

export async function saveQuizDraft(input: SaveQuizInput): Promise<QuizRow> {
  const supabase = getSupabaseClient();

  const isRevision = input.assessmentType === "revision";
  const isDevoir = input.assessmentType === "devoir";
  const isTest = input.assessmentType === "test";

  const payload = {
    teacher_id: input.teacherId,
    title: input.title.trim(),
    description: input.description.trim(),
    subject: input.subject,
    grade_level: input.gradeLevel,
    assessment_type: input.assessmentType,
    points_per_question_default: Math.max(1, Math.floor(input.pointsPerQuestionDefault)),
    passing_score_percent: Math.max(0, Math.min(100, Math.floor(input.passingScorePercent))),
    max_attempts: isTest ? 1 : Math.max(1, Math.floor(input.maxAttempts)),
    show_correction: input.showCorrection,
    // Mélange aussi pour le test, comme demandé à l’étape Notation
    shuffle_questions: input.shuffleQuestions,
    available_from: isDevoir ? input.availableFrom : null,
    deadline_at: isDevoir ? input.deadlineAt : null,
    duration_seconds: isDevoir ? input.durationSeconds : null,
    scheduled_start_at: isTest ? input.scheduledStartAt : null,
    early_open_minutes: isTest ? TEST_EARLY_OPEN_MINUTES : null,
    countdown_seconds: isTest ? TEST_COUNTDOWN_SECONDS : null,
    question_duration_seconds: isTest ? TEST_QUESTION_DURATION_SECONDS : null,
  };

  let quiz: QuizRow;
  if (input.quizId) {
    const { data: existingQuiz, error: existingErr } = await supabase
      .from("quizzes")
      .select("points_per_question_default")
      .eq("id", input.quizId)
      .single();
    if (existingErr) throw existingErr;

    const { data, error } = await supabase
      .from("quizzes")
      .update(payload)
      .eq("id", input.quizId)
      .select("*")
      .single();
    if (error) throw error;
    quiz = data;

    if (existingQuiz.points_per_question_default !== payload.points_per_question_default) {
      const { error: syncPointsErr } = await supabase
        .from("quiz_questions")
        .update({ points: payload.points_per_question_default })
        .eq("quiz_id", quiz.id);
      if (syncPointsErr) throw syncPointsErr;
    }
  } else {
    const { data, error } = await supabase
      .from("quizzes")
      .insert({ ...payload, status: "draft" })
      .select("*")
      .single();
    if (error) throw error;
    quiz = data;
  }

  const { error: delErr } = await supabase.from("quiz_assignments").delete().eq("quiz_id", quiz.id);
  if (delErr) throw delErr;

  if (!isRevision) {
    const rows = [
      ...Array.from(new Set(input.studentIds)).map((student_id) => ({
        quiz_id: quiz.id,
        student_id,
        class_id: null,
      })),
      ...Array.from(new Set(input.classIds)).map((class_id) => ({
        quiz_id: quiz.id,
        student_id: null,
        class_id,
      })),
    ];
    if (rows.length > 0) {
      const { error: insErr } = await supabase.from("quiz_assignments").insert(rows);
      if (insErr) throw insErr;
    }
  }

  return quiz;
}

export async function publishQuiz(quizId: string): Promise<QuizRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("publish_quiz", { p_quiz_id: quizId });
  if (error) throw error;
  return data;
}

export async function archiveQuiz(quizId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("quizzes").update({ status: "archived" }).eq("id", quizId);
  if (error) throw error;
}

export async function duplicateQuiz(quizId: string): Promise<QuizRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("duplicate_quiz", { p_quiz_id: quizId });
  if (error) throw error;
  return data;
}

export async function deleteQuiz(quizId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("quizzes").delete().eq("id", quizId);
  if (error) throw error;
}

export async function attachQuestionToQuiz(input: {
  quizId: string;
  questionId: string;
  position: number;
  points: number;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("quiz_questions").insert({
    quiz_id: input.quizId,
    question_id: input.questionId,
    position: input.position,
    points: Math.max(1, Math.floor(input.points)),
  });
  if (error) throw error;
}

export async function removeQuestionFromQuiz(quizQuestionId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("quiz_questions").delete().eq("id", quizQuestionId);
  if (error) throw error;
}

export async function listStudentQuizzes(): Promise<StudentQuizItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("list_student_quizzes");
  if (error) throw error;
  return (data ?? []) as StudentQuizItem[];
}
