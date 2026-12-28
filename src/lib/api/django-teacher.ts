/**
 * Typed frontend client for the layered Python Django REST Framework backend.
 * Proxied via Vite (`/api` -> `http://127.0.0.1:8000`) in development.
 * Interactive OpenAPI docs available at `/docs`.
 */

export type DjangoGroup = {
  id: number;
  name: string;
  grade_level: string;
  student_count: number;
};

export type DjangoTimetableSlot = {
  id: number;
  group: number;
  day_of_week: number;
  day_label: string;
  start_time: string;
  end_time: string;
  subject: string;
  room: string;
  teacher_name: string;
  slot_type: "course" | "lab" | "exam";
};

export type DjangoQuiz = {
  id: number;
  teacher_id: string;
  title: string;
  description: string;
  subject: string;
  grade_level: string;
  group: number | null;
  group_name: string | null;
  assessment_type: "revision" | "devoir" | "test";
  status: "draft" | "published" | "archived";
  available_from: string | null;
  deadline_at: string | null;
  scheduled_start_at: string | null;
  duration_minutes: number;
  points_per_question_default: string | number;
  negative_marking: string | number;
  passing_score_percent: number;
  max_attempts: number;
  show_correction: boolean;
  shuffle_questions: boolean;
  question_count: number;
};

export type DjangoSuggestedSlot = {
  date: string;
  day_label: string;
  start_time: string;
  end_time: string;
  scheduled_start_at: string;
};

export type DjangoAvailabilityResult = {
  group: { id: number; name: string; grade_level: string };
  date: string;
  day_of_week: number;
  day_label: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  available: boolean;
  conflicts: Array<{
    kind: string;
    id?: number;
    title: string;
    start_time: string;
    end_time: string;
    detail: string;
  }>;
  suggested_slots: DjangoSuggestedSlot[];
};

export type OpenTriviaCategory = { id: number; name: string };
export type OpenTriviaQuestion = {
  prompt: string;
  options: string[];
  correct_index: number;
  expected_answer: string;
  subject: string;
  category: string;
  difficulty: "facile" | "moyen" | "difficile";
  points: number;
  explanation: string;
};

export type DjangoPdfDraftQuestion = {
  id: number;
  draft: number;
  prompt: string;
  options: string[];
  correct_index: number;
  expected_answer: string;
  difficulty: "facile" | "moyen" | "difficile";
  points: string | number;
  explanation: string;
  confidence: string;
  validated: boolean;
  imported_question: number | null;
};

export type DjangoPdfDraft = {
  id: number;
  filename: string;
  subject: string;
  page_count: number;
  analysis_engine: string;
  extracted_chars: number;
  status: "review" | "imported";
  total_questions: number;
  validated_count: number;
  created_at: string;
  questions: DjangoPdfDraftQuestion[];
};

export class DjangoApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const DJANGO_API_URL = (
  import.meta.env["VITE_DJANGO_API_URL"] || ""
).replace(/\/$/, "");

function apiUrl(path: string) {
  return `${DJANGO_API_URL}${path}`;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
   res = await fetch(apiUrl(path), { ...init, headers });
  } catch {
    throw new DjangoApiError(
      "API Django inaccessible. Démarrez le backend (backend\\.venv\\Scripts\\python.exe backend\\manage.py runserver 8000).",
      0,
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new DjangoApiError(
        typeof data["error"] === "string" ? data["error"] : `Erreur HTTP ${res.status}`,
        res.status,
        data,
      );
    }
    return data as T;
  }
  if (!res.ok) {
    throw new DjangoApiError(`Erreur HTTP ${res.status}`, res.status);
  }
  return (await res.text()) as unknown as T;
}

export const djangoTeacherApi = {
  health: () => apiRequest<{ ok: boolean; framework: string; docs: string }>("/api/health/"),

  // Groups & Timetable
  listGroups: () => apiRequest<{ groups: DjangoGroup[] }>("/api/groups/"),
  getGroupTimetable: (groupId: number) =>
    apiRequest<{
      group: DjangoGroup;
      slots: DjangoTimetableSlot[];
      live_tests: DjangoQuiz[];
    }>(`/api/groups/${groupId}/timetable/`),
  addSlot: (payload: {
    group: number;
    day_of_week: number;
    start_time: string;
    end_time: string;
    subject: string;
    room?: string;
    teacher_name?: string;
    slot_type?: "course" | "lab" | "exam";
  }) =>
    apiRequest<{ slot: DjangoTimetableSlot }>("/api/timetable/slots/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteSlot: (slotId: number) =>
    apiRequest<{ ok: boolean }>(`/api/timetable/slots/${slotId}/`, { method: "DELETE" }),
  checkAvailability: (payload: {
    group_id: number;
    date: string;
    start_time: string;
    duration_minutes: number;
    exclude_quiz_id?: number;
  }) =>
    apiRequest<DjangoAvailabilityResult>("/api/timetable/check-availability/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Quizzes (used to persist & sync scheduled live tests in Django timetable)
  listQuizzes: (params?: { teacher_id?: string; assessment_type?: string }) => {
    const sp = new URLSearchParams();
    if (params?.teacher_id) sp.set("teacher_id", params.teacher_id);
    if (params?.assessment_type) sp.set("assessment_type", params.assessment_type);
    const qs = sp.toString();
    return apiRequest<{ quizzes: DjangoQuiz[] }>(`/api/quizzes/${qs ? `?${qs}` : ""}`);
  },
  createQuiz: (payload: {
    teacher_id?: string;
    title: string;
    description?: string;
    subject: string;
    grade_level?: string;
    group_id?: number | null;
    assessment_type: "revision" | "devoir" | "test";
    status?: "draft" | "published" | "archived";
    scheduled_start_at?: string | null;
    duration_minutes?: number;
    points_per_question_default?: number;
    passing_score_percent?: number;
    max_attempts?: number;
    show_correction?: boolean;
    shuffle_questions?: boolean;
  }) =>
    apiRequest<{ quiz: DjangoQuiz }>("/api/quizzes/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateQuiz: (
    quizId: number,
    payload: Partial<{
      title: string;
      description: string;
      subject: string;
      grade_level: string;
      group_id: number | null;
      assessment_type: "revision" | "devoir" | "test";
      status: "draft" | "published" | "archived";
      scheduled_start_at: string | null;
      duration_minutes: number;
      points_per_question_default: number;
      passing_score_percent: number;
      max_attempts: number;
      show_correction: boolean;
      shuffle_questions: boolean;
    }>,
  ) =>
    apiRequest<{ quiz: DjangoQuiz }>(`/api/quizzes/${quizId}/`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteQuiz: (quizId: number) =>
    apiRequest<{ ok: boolean }>(`/api/quizzes/${quizId}/`, { method: "DELETE" }),

  // CSV / JSON Question Bank Export (from Django DB)
  exportQuestionsBlob: async (format: "csv" | "json") => {
   const res = await fetch(apiUrl(`/api/questions/export/?format=${format}`));
    if (!res.ok) throw new DjangoApiError(`Export impossible (HTTP ${res.status})`, res.status);
    return res.blob();
  },
  importQuestions: (payload: { format: "csv" | "json"; content: string; default_subject?: string }) =>
    apiRequest<{ imported_count: number; error_count: number; errors: string[] }>(
      "/api/questions/import/",
      { method: "POST", body: JSON.stringify(payload) },
    ),

  // Open Trivia DB API
  getOpenTriviaCategories: () =>
    apiRequest<{ live: boolean; categories: OpenTriviaCategory[] }>("/api/opentdb/categories/"),
  fetchOpenTrivia: (payload: {
    amount: number;
    category_id?: string;
    difficulty?: string;
    type?: "multiple" | "boolean";
    subject?: string;
  }) =>
    apiRequest<{ live: boolean; questions: OpenTriviaQuestion[] }>("/api/opentdb/fetch/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  importOpenTrivia: (questions: OpenTriviaQuestion[]) =>
    apiRequest<{ imported_count: number; question_ids: number[] }>("/api/opentdb/import/", {
      method: "POST",
      body: JSON.stringify({ questions }),
    }),

  // PDF Question Generation, Review, Validation & Import
  generatePdfDraft: (formData: FormData) =>
    apiRequest<{ draft: DjangoPdfDraft }>("/api/pdf/generate/", {
      method: "POST",
      body: formData,
    }),
  updatePdfDraftQuestion: (dqId: number, patch: Partial<DjangoPdfDraftQuestion>) =>
    apiRequest<{ question: DjangoPdfDraftQuestion }>(`/api/pdf/draft-questions/${dqId}/`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deletePdfDraftQuestion: (dqId: number) =>
    apiRequest<{ ok: boolean }>(`/api/pdf/draft-questions/${dqId}/`, { method: "DELETE" }),
  importPdfDraft: (draftId: number, quizId?: number) =>
    apiRequest<{ imported_count: number; question_ids: number[] }>(
      `/api/pdf/drafts/${draftId}/import/`,
      { method: "POST", body: JSON.stringify(quizId ? { quiz_id: quizId } : {}) },
    ),
};

const SYNC_MAP_KEY = "quizarena-v2-django-live-test-map";

function readSyncMap(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SYNC_MAP_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeSyncMap(map: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SYNC_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getSyncedDjangoQuizId(supabaseQuizId: string): number | undefined {
  return readSyncMap()[supabaseQuizId];
}

export function setSyncedDjangoQuizId(supabaseQuizId: string, djangoQuizId: number | null) {
  const map = readSyncMap();
  if (djangoQuizId === null) delete map[supabaseQuizId];
  else map[supabaseQuizId] = djangoQuizId;
  writeSyncMap(map);
}

/**
 * Formats a `datetime-local` value ("YYYY-MM-DDTHH:mm") as a wall-clock ISO string
 * matching Django's timetable conflict checker (`YYYY-MM-DDTHH:mm:00Z`).
 */
export function toWallClockIso(datetimeLocal: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(datetimeLocal.trim());
  if (!match) return null;
  return `${match[1]}T${match[2]}:00Z`;
}

/** Formats a wall-clock ISO string stored by Django back to French display without TZ shift. */
export function formatWallClockDateTimeFr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
