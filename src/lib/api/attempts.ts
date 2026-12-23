import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AssessmentType,
  AttemptStatus,
  QuestionDifficulty,
  SmartGuardDbCategory,
  SmartGuardDbEventType,
  SmartGuardDbOutcome,
  SmartGuardDbStage,
} from "@/lib/supabase/database.types";
import type { SmartGuardViolation } from "@/lib/smartguard";

export interface AttemptQuestionChoice {
  id: string;
  position: number;
  label: string;
}

export interface AttemptQuestion {
  id: string;
  position: number;
  prompt: string;
  points: number;
  difficulty: QuestionDifficulty;
  choices: AttemptQuestionChoice[];
}

export type AttemptPhase =
  "too_early" | "waiting" | "countdown" | "active" | "submitted" | "expired";

export interface AttemptStatePayload {
  server_now: string;
  phase: AttemptPhase;
  attempt: {
    id: string;
    quiz_id: string;
    student_id: string;
    attempt_number: number;
    status: AttemptStatus;
    started_at: string;
    expires_at: string | null;
    submitted_at: string | null;
    expired_at: string | null;
    correct_count: number | null;
    incorrect_count: number | null;
    unanswered_count: number | null;
    earned_points: number | null;
    total_points: number | null;
    score_percent: number | null;
    duration_elapsed_seconds: number | null;
    smartguard_violation_count?: number;
    has_fraud_suspicion?: boolean;
  };
  quiz: {
    id: string;
    title: string;
    description: string;
    subject: string;
    grade_level: string;
    assessment_type: AssessmentType;
    show_correction: boolean;
    passing_score_percent: number;
    max_attempts: number;
    available_from: string | null;
    deadline_at: string | null;
    duration_seconds: number | null;
    scheduled_start_at: string | null;
    early_open_minutes: number | null;
    countdown_seconds: number | null;
    question_duration_seconds: number | null;
    question_count: number;
  };
  timing: {
    remaining_seconds: number | null;
    active_question_index: number | null;
    question_remaining_seconds: number | null;
    countdown_remaining_seconds: number | null;
    open_at: string | null;
    questions_start_at: string | null;
    ends_at: string | null;
  };
  questions: AttemptQuestion[];
  answers: Record<string, string>;
}

export type SmartGuardAnswerStatus = "valid" | "penalized" | "invalidated";

export interface CorrectionSmartGuardEvent {
  id: string;
  event_type: SmartGuardDbEventType;
  category: SmartGuardDbCategory;
  outcome: SmartGuardDbOutcome;
  elapsed_quiz_seconds: number;
  occurred_at: string;
}

export interface CorrectionItem {
  question_id: string;
  position: number;
  prompt: string;
  explanation: string | null;
  source_reference?: string | null;
  question_type?: string | null;
  points: number;
  earned_points: number;
  selected_choice_id: string | null;
  is_correct: boolean;
  is_unanswered: boolean;
  smartguard_violation_count?: number;
  smartguard_status?: SmartGuardAnswerStatus;
  smartguard_reason?: string | null;
  smartguard_events?: CorrectionSmartGuardEvent[];
  choices: {
    id: string;
    position: number;
    label: string;
    is_correct: boolean;
  }[];
}

export interface CorrectionPayload {
  allowed: boolean;
  reason?: string;
  has_fraud_suspicion?: boolean;
  smartguard_violation_count?: number;
  smartguard_penalized_count?: number;
  smartguard_invalidated_count?: number;
  smartguard_events?: (CorrectionSmartGuardEvent & {
    question_id?: string | null;
    quiz_stage?: string;
  })[];
  items: CorrectionItem[];
}

export async function startOrResumeAttempt(quizId: string): Promise<AttemptStatePayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("start_or_resume_attempt", { p_quiz_id: quizId });
  if (error) throw error;
  return data as AttemptStatePayload;
}

export async function getAttemptState(attemptId: string): Promise<AttemptStatePayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("get_attempt_state", { p_attempt_id: attemptId });
  if (error) throw error;
  return data as AttemptStatePayload;
}

export async function saveAttemptAnswer(
  attemptId: string,
  questionId: string,
  choiceId: string | null,
): Promise<{ saved: boolean; reason?: string; server_now?: string }> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("save_attempt_answer", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_choice_id: choiceId,
  });
  if (error) throw error;
  return data;
}

export async function submitAttempt(attemptId: string): Promise<AttemptStatePayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("submit_attempt", { p_attempt_id: attemptId });
  if (error) throw error;
  return data as AttemptStatePayload;
}

export async function getAttemptCorrection(attemptId: string): Promise<CorrectionPayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("get_attempt_correction", { p_attempt_id: attemptId });
  if (error) throw error;
  return data as CorrectionPayload;
}

export async function recordSmartGuardEvent(
  attemptId: string,
  violation: SmartGuardViolation,
  questionId?: string | null,
): Promise<boolean> {
  if (violation.quizStage === "done") return false;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("record_smartguard_event", {
    p_attempt_id: attemptId,
    p_client_event_id: violation.id,
    p_event_type: violation.eventType as SmartGuardDbEventType,
    p_category: violation.category as SmartGuardDbCategory,
    p_outcome: violation.outcome as SmartGuardDbOutcome,
    p_quiz_stage: violation.quizStage as SmartGuardDbStage,
    p_elapsed_quiz_seconds: Math.max(0, Math.floor(violation.elapsedQuizTime)),
    p_question_id: questionId ?? null,
  });
  if (error) throw error;
  return data;
}
