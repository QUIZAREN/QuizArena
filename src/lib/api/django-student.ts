/**
 * Typed frontend client for the authenticated Django Student REST API.
 * Proxied via Vite (`/api` -> `http://127.0.0.1:8000`) in development.
 *
 * Every request forwards the Supabase Auth Bearer access token so Django
 * verifies the session and executes all queries/RPCs with PostgreSQL RLS intact.
 */

import type { AssessmentType, AttemptStatus, QuizStatus } from "@/lib/supabase/database.types";
import type { AttemptStatePayload } from "./attempts";

export type StudentQuizAvailabilityState =
  | "open"
  | "in_progress"
  | "upcoming"
  | "waiting_room"
  | "live"
  | "closed"
  | "completed"
  | "expired";

export interface StudentLevelProgress {
  total_earned_points: number;
  level: number;
  points_in_current_level: number;
  points_to_next_level: number;
  progress_percent: number;
}

export interface DjangoStudentProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  account_status: string;
  grade_level: string | null;
  subject: string | null;
  total_earned_points: number;
  level: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface DjangoStudentQuizItem {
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
  availability: {
    state: StudentQuizAvailabilityState;
    label: string;
    can_start_or_resume: boolean;
  };
  priority?: {
    tier: 0 | 1 | 2 | 3;
    urgency: "urgent" | "due_soon" | "upcoming" | "completed" | "expired";
    sort_time_ms: number | null;
  };
}

export interface DjangoStudentQuizzesResponse {
  server_now: string;
  count: number;
  quizzes: DjangoStudentQuizItem[];
}

export interface DjangoStudentDashboardResponse {
  server_now: string;
  profile: DjangoStudentProfile;
  classes: Array<{
    membership_id: string;
    id: string;
    name: string;
    grade_level: string | null;
    subject: string | null;
  }>;
  level_progress: StudentLevelProgress;
  stats: {
    available_quizzes_total: number;
    actionable_quizzes_count: number;
    quiz_counts_by_type: {
      revision: number;
      devoir: number;
      test: number;
    };
    submitted_attempts_count: number;
    expired_attempts_count: number;
    in_progress_attempts_count: number;
    average_score: number;
    average_out_of_twenty: number | null;
  };
  actionable_quizzes: DjangoStudentQuizItem[];
  recent_attempts: Array<{
    attempt_id: string;
    quiz_id: string;
    quiz_title: string;
    subject: string;
    assessment_type: AssessmentType | null;
    status: AttemptStatus;
    score_percent: number | null;
    submitted_at: string | null;
    expired_at: string | null;
  }>;
}

export class DjangoStudentApiError extends Error {
  status: number;
  code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function studentRequest<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new DjangoStudentApiError(
      "API Django inaccessible. Vérifiez que le serveur backend est démarré (npm run backend).",
      0,
      "network_error",
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        typeof data["error"] === "string"
          ? data["error"]
          : typeof data["detail"] === "string"
            ? data["detail"]
            : `Erreur HTTP ${res.status}`;
      const code = typeof data["code"] === "string" ? data["code"] : undefined;
      throw new DjangoStudentApiError(msg, res.status, code);
    }
    return data as T;
  }

  if (!res.ok) {
    throw new DjangoStudentApiError(`Erreur HTTP ${res.status}`, res.status);
  }

  return (await res.text()) as unknown as T;
}

export const djangoStudentApi = {
  getDashboard: (accessToken: string) =>
    studentRequest<DjangoStudentDashboardResponse>("/api/student/dashboard/", accessToken),

  listQuizzes: (accessToken: string, assessmentType?: AssessmentType) => {
    const qs = assessmentType ? `?assessment_type=${encodeURIComponent(assessmentType)}` : "";
    return studentRequest<DjangoStudentQuizzesResponse>(`/api/student/quizzes/${qs}`, accessToken);
  },

  startOrResumeAttempt: (accessToken: string, quizId: string) =>
    studentRequest<AttemptStatePayload>(
      `/api/student/quizzes/${encodeURIComponent(quizId)}/attempts/`,
      accessToken,
      { method: "POST" },
    ),
};
