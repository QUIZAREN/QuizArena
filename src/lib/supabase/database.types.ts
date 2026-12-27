export type UserRole = "student" | "teacher" | "admin";
export type AccountStatus = "pending" | "approved" | "rejected" | "suspended";
export type AssessmentType = "revision" | "devoir" | "test";
export type QuizStatus = "draft" | "published" | "archived";
export type QuestionDifficulty = "facile" | "moyen" | "difficile";
export type QuestionSource = "manuelle" | "bibliotheque" | "import_csv" | "import_json" | "pdf";
export type AttemptStatus = "in_progress" | "submitted" | "expired";
export type SmartGuardDbEventType =
  | "clipboard_copy"
  | "clipboard_paste"
  | "clipboard_cut"
  | "context_menu"
  | "restricted_shortcut"
  | "tab_hidden"
  | "window_blur"
  | "fullscreen_exit";
export type SmartGuardDbCategory = "preventive" | "behavioral";
export type SmartGuardDbOutcome = "blocked" | "detected";
export type SmartGuardDbStage = "quiz" | "confirm";

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  account_status: AccountStatus;
  subject: string | null;
  grade_level: string | null;
  total_earned_points: number;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ClassRow = {
  id: string;
  teacher_id: string | null;
  name: string;
  grade_level: string | null;
  subject: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
};

export type ClassTeacherRow = {
  id: string;
  class_id: string;
  teacher_id: string;
  assigned_at: string;
};

export type TeacherSubjectStatus = "pending" | "approved" | "rejected";

export type TeacherSubjectRow = {
  id: string;
  teacher_id: string;
  subject: string;
  status: TeacherSubjectStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
};

export type TeacherClassSubjectRow = {
  id: string;
  teacher_id: string;
  class_id: string;
  subject: string;
  assigned_by: string | null;
  assigned_at: string;
};

export type ConversationCategory =
  | "Matière"
  | "Affectation"
  | "Changement de groupe"
  | "Problème technique"
  | "Réclamation"
  | "Autre";

export type ConversationStatus = "open" | "pending" | "resolved" | "closed";

export type ConversationRow = {
  id: string;
  creator_id: string;
  creator_role: UserRole;
  subject: string;
  category: ConversationCategory;
  status: ConversationStatus;
  metadata: Record<string, unknown>;
  last_message_at: string;
  last_message_preview: string;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: UserRole;
  body: string;
  action_type: string | null;
  action_payload: Record<string, unknown> | null;
  is_read_by_admin: boolean;
  is_read_by_creator: boolean;
  created_at: string;
};

export type ClassMemberRow = {
  id: string;
  class_id: string;
  student_id: string;
  joined_at: string;
};

export type QuestionRow = {
  id: string;
  teacher_id: string;
  prompt: string;
  subject: string;
  difficulty: QuestionDifficulty;
  points: number;
  source: QuestionSource;
  explanation: string | null;
  is_library: boolean;
  created_at: string;
  updated_at: string;
};

export type QuestionChoiceRow = {
  id: string;
  question_id: string;
  position: number;
  label: string;
  is_correct: boolean;
};

export type QuizRow = {
  id: string;
  teacher_id: string;
  title: string;
  description: string;
  subject: string;
  grade_level: string;
  assessment_type: AssessmentType;
  status: QuizStatus;
  points_per_question_default: number;
  passing_score_percent: number;
  max_attempts: number;
  show_correction: boolean;
  shuffle_questions: boolean;
  available_from: string | null;
  deadline_at: string | null;
  duration_seconds: number | null;
  scheduled_start_at: string | null;
  early_open_minutes: number | null;
  countdown_seconds: number | null;
  question_duration_seconds: number | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type QuizQuestionRow = {
  id: string;
  quiz_id: string;
  question_id: string;
  position: number;
  points: number;
};

export type QuizAssignmentRow = {
  id: string;
  quiz_id: string;
  student_id: string | null;
  class_id: string | null;
  assigned_at: string;
};

export type AttemptRow = {
  id: string;
  quiz_id: string;
  student_id: string;
  attempt_number: number;
  status: AttemptStatus;
  started_at: string;
  expires_at: string | null;
  submitted_at: string | null;
  expired_at: string | null;
  question_order: string[];
  correct_count: number | null;
  incorrect_count: number | null;
  unanswered_count: number | null;
  earned_points: number | null;
  total_points: number | null;
  score_percent: number | null;
  duration_elapsed_seconds: number | null;
  smartguard_violation_count: number;
  smartguard_penalized_count: number;
  smartguard_invalidated_count: number;
  has_fraud_suspicion: boolean;
  created_at: string;
  updated_at: string;
};

export type AttemptAnswerRow = {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_choice_id: string | null;
  is_correct: boolean | null;
  earned_points: number | null;
  smartguard_violation_count: number;
  smartguard_status: "valid" | "penalized" | "invalidated";
  smartguard_reason: string | null;
  answered_at: string;
};

export type SmartGuardEventRow = {
  id: string;
  attempt_id: string;
  question_id: string | null;
  client_event_id: string;
  event_type: SmartGuardDbEventType;
  category: SmartGuardDbCategory;
  outcome: SmartGuardDbOutcome;
  quiz_stage: SmartGuardDbStage;
  elapsed_quiz_seconds: number;
  occurred_at: string;
};

export type TimetableSlotDbRow = {
  id: string;
  class_id: string;
  teacher_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  subject: string;
  teacher_name: string;
  slot_type: "test" | "devoir";
  created_at: string;
  updated_at: string;
};

type TableDef<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12.2.3 (519615d)";
  };
  public: {
    Tables: {
      profiles: TableDef<ProfileRow>;
      classes: TableDef<
        ClassRow,
        Pick<ClassRow, "name"> &
          Partial<
            Pick<
              ClassRow,
              | "id"
              | "teacher_id"
              | "grade_level"
              | "subject"
              | "description"
              | "created_at"
              | "updated_at"
            >
          >
      >;
      class_teachers: TableDef<
        ClassTeacherRow,
        Pick<ClassTeacherRow, "class_id" | "teacher_id"> &
          Partial<Pick<ClassTeacherRow, "id" | "assigned_at">>
      >;
      teacher_subjects: TableDef<
        TeacherSubjectRow,
        Pick<TeacherSubjectRow, "teacher_id" | "subject"> &
          Partial<
            Pick<TeacherSubjectRow, "id" | "status" | "approved_by" | "approved_at" | "created_at">
          >
      >;
      teacher_class_subjects: TableDef<
        TeacherClassSubjectRow,
        Pick<TeacherClassSubjectRow, "teacher_id" | "class_id" | "subject"> &
          Partial<Pick<TeacherClassSubjectRow, "id" | "assigned_by" | "assigned_at">>
      >;
      conversations: TableDef<
        ConversationRow,
        Pick<ConversationRow, "creator_id" | "creator_role" | "subject" | "category"> &
          Partial<
            Pick<
              ConversationRow,
              | "id"
              | "status"
              | "metadata"
              | "last_message_at"
              | "last_message_preview"
              | "resolved_by"
              | "resolved_at"
              | "created_at"
              | "updated_at"
            >
          >
      >;
      messages: TableDef<
        MessageRow,
        Pick<MessageRow, "conversation_id" | "sender_id" | "sender_role" | "body"> &
          Partial<
            Pick<
              MessageRow,
              | "id"
              | "action_type"
              | "action_payload"
              | "is_read_by_admin"
              | "is_read_by_creator"
              | "created_at"
            >
          >
      >;
      class_members: TableDef<
        ClassMemberRow,
        Pick<ClassMemberRow, "class_id" | "student_id"> &
          Partial<Pick<ClassMemberRow, "id" | "joined_at">>
      >;
      timetable_slots: TableDef<
        TimetableSlotDbRow,
        Pick<
          TimetableSlotDbRow,
          "class_id" | "day_of_week" | "start_time" | "end_time" | "subject"
        > &
          Partial<
            Pick<
              TimetableSlotDbRow,
              "id" | "teacher_id" | "teacher_name" | "slot_type" | "created_at" | "updated_at"
            >
          >
      >;
      questions: TableDef<
        QuestionRow,
        Pick<QuestionRow, "teacher_id" | "prompt" | "subject"> &
          Partial<
            Pick<
              QuestionRow,
              | "id"
              | "difficulty"
              | "points"
              | "source"
              | "explanation"
              | "is_library"
              | "created_at"
              | "updated_at"
            >
          >
      >;
      question_choices: TableDef<
        QuestionChoiceRow,
        Pick<QuestionChoiceRow, "question_id" | "position" | "label" | "is_correct"> &
          Partial<Pick<QuestionChoiceRow, "id">>
      >;
      quizzes: TableDef<
        QuizRow,
        Pick<QuizRow, "teacher_id" | "title" | "subject" | "grade_level" | "assessment_type"> &
          Partial<
            Omit<QuizRow, "teacher_id" | "title" | "subject" | "grade_level" | "assessment_type">
          >
      >;
      quiz_questions: TableDef<
        QuizQuestionRow,
        Pick<QuizQuestionRow, "quiz_id" | "question_id" | "position" | "points"> &
          Partial<Pick<QuizQuestionRow, "id">>
      >;
      quiz_assignments: TableDef<
        QuizAssignmentRow,
        Pick<QuizAssignmentRow, "quiz_id"> &
          Partial<Pick<QuizAssignmentRow, "id" | "student_id" | "class_id" | "assigned_at">>
      >;
      attempts: TableDef<AttemptRow>;
      attempt_answers: TableDef<AttemptAnswerRow>;
      smartguard_events: TableDef<SmartGuardEventRow>;
    };
    Views: Record<string, never>;
    Functions: {
      get_server_time: { Args: Record<string, never>; Returns: string };
      review_teacher_account: {
        Args: { p_teacher_id: string; p_decision: AccountStatus };
        Returns: ProfileRow;
      };
      search_students_for_teacher: {
        Args: { p_query?: string };
        Returns: { id: string; email: string; full_name: string; grade_level: string | null }[];
      };
      publish_quiz: { Args: { p_quiz_id: string }; Returns: QuizRow };
      duplicate_quiz: { Args: { p_quiz_id: string }; Returns: QuizRow };
      list_student_quizzes: { Args: Record<string, never>; Returns: unknown };
      start_or_resume_attempt: { Args: { p_quiz_id: string }; Returns: unknown };
      get_attempt_state: { Args: { p_attempt_id: string }; Returns: unknown };
      save_attempt_answer: {
        Args: { p_attempt_id: string; p_question_id: string; p_choice_id: string | null };
        Returns: { saved: boolean; reason?: string; server_now?: string };
      };
      submit_attempt: { Args: { p_attempt_id: string }; Returns: unknown };
      get_attempt_correction: { Args: { p_attempt_id: string }; Returns: unknown };
      record_smartguard_event: {
        Args: {
          p_attempt_id: string;
          p_client_event_id: string;
          p_event_type: SmartGuardDbEventType;
          p_category: SmartGuardDbCategory;
          p_outcome: SmartGuardDbOutcome;
          p_quiz_stage: SmartGuardDbStage;
          p_elapsed_quiz_seconds: number;
          p_question_id?: string | null;
        };
        Returns: boolean;
      };
      get_leaderboard: {
        Args: { p_class_id?: string | null };
        Returns: {
          rank: number;
          student_id: string;
          full_name: string;
          total_earned_points: number;
          level: number;
          average_score: number;
          submitted_count: number;
          is_current_user: boolean;
        }[];
      };
      get_quiz_analytics: { Args: { p_quiz_id: string }; Returns: unknown };
      get_quiz_monitoring: { Args: { p_quiz_id: string }; Returns: unknown };
      import_questions_batch: { Args: { p_questions: unknown }; Returns: number };
      check_and_save_quiz_assignments: {
        Args: { p_quiz_id: string; p_class_ids: string[]; p_student_ids: string[] };
        Returns: undefined;
      };
      mark_conversation_read: {
        Args: { p_conversation_id: string };
        Returns: undefined;
      };
      admin_execute_conversation_action: {
        Args: {
          p_conversation_id: string;
          p_action_type: string;
          p_payload?: Record<string, unknown>;
        };
        Returns: ConversationRow;
      };
      get_admin_dashboard_stats: {
        Args: { p_days?: number };
        Returns: unknown;
      };
    };
    Enums: {
      user_role: UserRole;
      account_status: AccountStatus;
      assessment_type: AssessmentType;
      quiz_status: QuizStatus;
      question_difficulty: QuestionDifficulty;
      question_source: QuestionSource;
      attempt_status: AttemptStatus;
      smartguard_event_type: SmartGuardDbEventType;
      smartguard_category: SmartGuardDbCategory;
      smartguard_outcome: SmartGuardDbOutcome;
      smartguard_stage: SmartGuardDbStage;
    };
    CompositeTypes: Record<string, never>;
  };
};
