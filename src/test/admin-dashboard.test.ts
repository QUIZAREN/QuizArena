import { afterEach, describe, expect, it, vi } from "vitest";

const { mockRpc } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    rpc: mockRpc,
  }),
}));

import { getAdminDashboardStats } from "@/lib/api/admin-dashboard";

afterEach(() => {
  vi.clearAllMocks();
});

describe("Admin Dashboard analytics API", () => {
  it("calls get_admin_dashboard_stats RPC with selected day window", async () => {
    const payload = {
      days: 7,
      totals: {
        total_users: 12,
        active_students: 8,
        approved_teachers: 3,
        pending_teachers: 0,
        total_classes: 3,
        total_subjects: 3,
        total_assessments: 10,
        completed_attempts: 17,
        expired_attempts: 7,
        in_progress_attempts: 3,
        avg_student_score: 72,
        open_conversations: 1,
        unread_messages: 2,
      },
      registration_trends: [{ date: "2026-12-25", students: 5, teachers: 0, total: 5 }],
      activity_trends: [{ date: "2026-12-25", attempts: 4, quizzes: 2 }],
      students_by_class: [{ class_id: "c1", name: "1CP", student_count: 3, teacher_count: 3 }],
      assessments_by_type: [
        { type: "revision", count: 4 },
        { type: "devoir", count: 3 },
        { type: "test", count: 3 },
      ],
      teacher_stats: [],
    };

    mockRpc.mockResolvedValue({ data: payload, error: null });

    const res = await getAdminDashboardStats(7);
    expect(mockRpc).toHaveBeenCalledWith("get_admin_dashboard_stats", { p_days: 7 });
    expect(res.totals.total_users).toBe(12);
    expect(res.totals.active_students).toBe(8);
    expect(res.students_by_class[0]?.name).toBe("1CP");
  });
});
