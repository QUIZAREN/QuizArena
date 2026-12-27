import { getSupabaseClient } from "@/lib/supabase/client";
import type { AssessmentType } from "@/lib/supabase/database.types";

export interface AdminDashboardStats {
  days: number;
  totals: {
    total_users: number;
    active_students: number;
    approved_teachers: number;
    pending_teachers: number;
    total_classes: number;
    total_subjects: number;
    total_assessments: number;
    completed_attempts: number;
    expired_attempts: number;
    in_progress_attempts: number;
    avg_student_score: number;
    open_conversations: number;
    unread_messages: number;
  };
  registration_trends: {
    date: string;
    students: number;
    teachers: number;
    total: number;
  }[];
  activity_trends: {
    date: string;
    attempts: number;
    quizzes: number;
  }[];
  students_by_class: {
    class_id: string;
    name: string;
    student_count: number;
    teacher_count: number;
  }[];
  assessments_by_type: {
    type: AssessmentType;
    count: number;
  }[];
  teacher_stats: {
    teacher_id: string;
    full_name: string;
    quiz_count: number;
    submitted_attempts: number;
    class_count: number;
  }[];
}

export async function getAdminDashboardStats(days: 7 | 30 | 90 = 30): Promise<AdminDashboardStats> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("get_admin_dashboard_stats", { p_days: days });
  if (error) throw error;
  return data as AdminDashboardStats;
}
