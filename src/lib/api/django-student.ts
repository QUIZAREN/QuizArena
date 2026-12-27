/**
 * Typed frontend client for the authenticated Django Student REST API.
 * Proxied via Vite (`/api` -> `http://127.0.0.1:8000`) in development.
 *
 * Every request forwards the Supabase Auth Bearer access token so Django
 * verifies the session and executes all queries/RPCs with PostgreSQL RLS intact.
 */

import type { AssessmentType, AttemptStatus, QuizStatus } from "@/lib/supabase/database.types";
import type { AttemptStatePayload, CorrectionPayload } from "./attempts";
const DJANGO_API_URL = (
  import.meta.env["VITE_DJANGO_API_URL"] || ""
).replace(/\/$/, "");

function apiUrl(path: string) {
  return `${DJANGO_API_URL}${path}`;
}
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
res = await fetch(apiUrl(path), { ...init, headers });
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

export type PdfQuestionType = "mcq" | "true_false";
export type PdfQuestionStyle = "mixed" | "mcq" | "true_false";
export type PdfDifficulty = "facile" | "moyen" | "difficile";

export interface StudentPdfChoice {
  id: string;
  position: number;
  label: string;
}

export interface StudentPdfQuestion {
  id: string;
  position: number;
  prompt: string;
  question_type: PdfQuestionType;
  difficulty: PdfDifficulty;
  points: number;
  source_reference: string;
  choices: StudentPdfChoice[];
}

export interface StudentPdfQuizSummary {
  id: string;
  title: string;
  filename: string;
  subject: string;
  page_count: number;
  is_scanned: boolean;
  difficulty: PdfDifficulty;
  language: "fr" | "en";
  model_used: string;
  question_count: number;
  total_points: number;
  created_at: string;
  latest_attempt: {
    id: string;
    status: "in_progress" | "submitted";
    score_percent: number | null;
    earned_points: number | null;
    total_points: number | null;
    submitted_at: string | null;
  } | null;
}

export interface StudentPdfQuizPreview extends StudentPdfQuizSummary {
  questions: StudentPdfQuestion[];
}

export interface StudentPdfAttemptState {
  server_now: string;
  status: "in_progress" | "submitted";
  attempt: {
    id: string;
    quiz_id: string;
    status: "in_progress" | "submitted";
    started_at: string;
    submitted_at: string | null;
    correct_count: number | null;
    incorrect_count: number | null;
    unanswered_count: number | null;
    earned_points: number | null;
    total_points: number | null;
    score_percent: number | null;
  };
  quiz: StudentPdfQuizSummary;
  questions: StudentPdfQuestion[];
  answers: Record<string, string>;
  correction:
    | (CorrectionPayload & {
        items: Array<
          CorrectionPayload["items"][number] & {
            question_type?: PdfQuestionType;
            source_reference?: string;
          }
        >;
      })
    | null;
}

export interface GeneratePdfQuizParams {
  file: File;
  title?: string;
  subject?: string;
  questionCount: number;
  difficulty: PdfDifficulty;
  questionStyle: PdfQuestionStyle;
  language: "fr" | "en";
  onUploadProgress?: (percent: number) => void;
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

  // Personal Gemini PDF Quizzes (strictly isolated per authenticated student)
  listPdfQuizzes: (accessToken: string) =>
    studentRequest<{ count: number; quizzes: StudentPdfQuizSummary[] }>(
      "/api/student/pdf-quizzes/",
      accessToken,
    ),

  getPdfQuiz: (accessToken: string, quizId: string) =>
    studentRequest<{ quiz: StudentPdfQuizPreview }>(
      `/api/student/pdf-quizzes/${encodeURIComponent(quizId)}/`,
      accessToken,
    ),

  deletePdfQuiz: (accessToken: string, quizId: string) =>
    studentRequest<{ ok: boolean }>(
      `/api/student/pdf-quizzes/${encodeURIComponent(quizId)}/`,
      accessToken,
      { method: "DELETE" },
    ),

  generatePdfQuiz: (accessToken: string, params: GeneratePdfQuizParams) =>
    new Promise<{ quiz: StudentPdfQuizPreview }>((resolve, reject) => {
      const formData = new FormData();
      formData.append("file", params.file);
      if (params.title?.trim()) formData.append("title", params.title.trim());
      if (params.subject?.trim()) formData.append("subject", params.subject.trim());
      formData.append("question_count", String(params.questionCount));
      formData.append("difficulty", params.difficulty);
      formData.append("question_style", params.questionStyle);
      formData.append("language", params.language);

      const xhr = new XMLHttpRequest();
xhr.open("POST", apiUrl("/api/student/pdf-quizzes/generate/"));      xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && params.onUploadProgress) {
          params.onUploadProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || "{}") as Record<string, unknown>;
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data as { quiz: StudentPdfQuizPreview });
          } else {
            const msg =
              typeof data["error"] === "string"
                ? data["error"]
                : typeof data["detail"] === "string"
                  ? data["detail"]
                  : `Erreur HTTP ${xhr.status}`;
            const code = typeof data["code"] === "string" ? data["code"] : undefined;
            reject(new DjangoStudentApiError(msg, xhr.status, code));
          }
        } catch {
          reject(new DjangoStudentApiError(`Erreur HTTP ${xhr.status}`, xhr.status));
        }
      };

      xhr.onerror = () => {
        reject(
          new DjangoStudentApiError(
            "API Django inaccessible. Vérifiez que le serveur backend est démarré (npm run backend).",
            0,
            "network_error",
          ),
        );
      };

      xhr.send(formData);
    }),

  startPdfAttempt: (accessToken: string, quizId: string) =>
    studentRequest<StudentPdfAttemptState>(
      `/api/student/pdf-quizzes/${encodeURIComponent(quizId)}/attempts/`,
      accessToken,
      { method: "POST" },
    ),

  savePdfAnswer: (
    accessToken: string,
    attemptId: string,
    questionId: string,
    choiceId: string | null,
  ) =>
    studentRequest<{ saved: boolean; server_now?: string }>(
      `/api/student/pdf-attempts/${encodeURIComponent(attemptId)}/answers/`,
      accessToken,
      {
        method: "PUT",
        body: JSON.stringify({ question_id: questionId, choice_id: choiceId }),
      },
    ),

  submitPdfAttempt: (accessToken: string, attemptId: string) =>
    studentRequest<StudentPdfAttemptState>(
      `/api/student/pdf-attempts/${encodeURIComponent(attemptId)}/submit/`,
      accessToken,
      { method: "POST" },
    ),

  getPdfCorrection: (accessToken: string, attemptId: string) =>
    studentRequest<CorrectionPayload>(
      `/api/student/pdf-attempts/${encodeURIComponent(attemptId)}/correction/`,
      accessToken,
    ),
};
