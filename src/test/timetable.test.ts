import { afterEach, describe, expect, it, vi } from "vitest";

const { mockFrom, mockRpc } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    from: mockFrom,
    rpc: mockRpc,
  }),
}));

import {
  createTimetableSlot,
  deleteTimetableSlot,
  listClassesTimetable,
  updateTimetableSlot,
} from "@/lib/api/timetable";
import { saveQuizDraft } from "@/lib/api/quizzes";

afterEach(() => {
  vi.clearAllMocks();
});

describe("Supabase timetable API (Test & Devoir only, no rooms)", () => {
  it("validates endTime > startTime on create and update", async () => {
    await expect(
      createTimetableSlot({
        classId: "c1",
        teacherId: "t1",
        dayOfWeek: 1,
        startTime: "10:00",
        endTime: "10:00",
        subject: "Algorithmique",
        teacherName: "Marie Dupont",
        slotType: "test",
      }),
    ).rejects.toThrow("postérieure");

    await expect(
      updateTimetableSlot("s1", {
        dayOfWeek: 6,
        startTime: "14:00",
        endTime: "13:00",
        subject: "Bases de données",
        teacherName: "Paul Martin",
        slotType: "devoir",
      }),
    ).rejects.toThrow("postérieure");
  });

  it("creates, updates, and deletes a timetable slot without room field", async () => {
    const slotRow = {
      id: "slot-1",
      class_id: "c1",
      teacher_id: "t1",
      day_of_week: 6,
      start_time: "09:00",
      end_time: "10:30",
      subject: "Algorithmique",
      teacher_name: "Marie Dupont",
      slot_type: "test" as const,
      created_at: "2026-12-25T00:00:00Z",
      updated_at: "2026-12-25T00:00:00Z",
    };

    const singleCreate = vi.fn().mockResolvedValue({ data: slotRow, error: null });
    const selectCreate = vi.fn().mockReturnValue({ single: singleCreate });
    const insertFn = vi.fn().mockReturnValue({ select: selectCreate });

    const singleUpdate = vi.fn().mockResolvedValue({
      data: { ...slotRow, slot_type: "devoir", day_of_week: 7 },
      error: null,
    });
    const selectUpdate = vi.fn().mockReturnValue({ single: singleUpdate });
    const eqUpdate = vi.fn().mockReturnValue({ select: selectUpdate });
    const updateFn = vi.fn().mockReturnValue({ eq: eqUpdate });

    const eqDelete = vi.fn().mockResolvedValue({ error: null });
    const deleteFn = vi.fn().mockReturnValue({ eq: eqDelete });

    mockFrom.mockImplementation((table: string) => {
      expect(table).toBe("timetable_slots");
      return {
        insert: insertFn,
        update: updateFn,
        delete: deleteFn,
      };
    });

    const created = await createTimetableSlot({
      classId: "c1",
      teacherId: "t1",
      dayOfWeek: 6,
      startTime: "09:00",
      endTime: "10:30",
      subject: "Algorithmique",
      teacherName: "Marie Dupont",
      slotType: "test",
    });
    expect(created.id).toBe("slot-1");
    expect(created.slot_type).toBe("test");
    expect("room" in created).toBe(false);

    const updated = await updateTimetableSlot("slot-1", {
      dayOfWeek: 7,
      startTime: "09:00",
      endTime: "10:30",
      subject: "Algorithmique",
      teacherName: "Marie Dupont",
      slotType: "devoir",
    });
    expect(updated.slot_type).toBe("devoir");
    expect(updated.day_of_week).toBe(7);

    await deleteTimetableSlot("slot-1");
    expect(eqDelete).toHaveBeenCalledWith("id", "slot-1");
  });

  it("loads slots and live tests per class from Supabase", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "timetable_slots") {
        return {
          select: () => ({
            in: () => ({
              order: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: "s1",
                        class_id: "c1",
                        teacher_id: "t1",
                        day_of_week: 2,
                        start_time: "10:00",
                        end_time: "11:30",
                        subject: "Architecture des ordinateurs",
                        teacher_name: "Paul Martin",
                        slot_type: "devoir",
                        created_at: "2026-12-25T00:00:00Z",
                        updated_at: "2026-12-25T00:00:00Z",
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      if (table === "quiz_assignments") {
        return {
          select: () => ({
            in: () =>
              Promise.resolve({
                data: [{ class_id: "c1", quiz_id: "q1" }],
                error: null,
              }),
          }),
        };
      }
      if (table === "quizzes") {
        return {
          select: () => ({
            in: () => ({
              eq: () => ({
                not: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: "q1",
                        title: "Test Live Algo",
                        subject: "Algorithmique",
                        assessment_type: "test",
                        status: "published",
                        scheduled_start_at: "2026-12-26T09:00:00Z",
                        duration_seconds: 1800,
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const res = await listClassesTimetable(["c1", "c2"]);
    expect(res["c1"]?.slots).toHaveLength(1);
    expect(res["c1"]?.slots[0]?.slot_type).toBe("devoir");
    expect(res["c1"]?.liveTests).toHaveLength(1);
    expect(res["c1"]?.liveTests[0]?.duration_minutes).toBe(30);
    expect(res["c2"]?.slots).toHaveLength(0);
    expect(res["c2"]?.liveTests).toHaveLength(0);
  });

  it("enforces server-side conflict check RPC in saveQuizDraft", async () => {
    const quizRow = {
      id: "quiz-1",
      teacher_id: "t1",
      title: "Test Algo",
      description: "",
      subject: "Algorithmique",
      grade_level: "5e",
      assessment_type: "test" as const,
      status: "draft" as const,
      points_per_question_default: 2,
      passing_score_percent: 50,
      max_attempts: 1,
      show_correction: true,
      shuffle_questions: true,
      available_from: null,
      deadline_at: null,
      duration_seconds: null,
      scheduled_start_at: "2026-12-27T10:00:00Z",
      early_open_minutes: 15,
      countdown_seconds: 3,
      question_duration_seconds: 25,
      created_at: "2026-12-25T00:00:00Z",
      updated_at: "2026-12-25T00:00:00Z",
    };

    mockFrom.mockImplementation((table: string) => {
      expect(table).toBe("quizzes");
      return {
        insert: () => ({
          select: () => ({
            single: () => Promise.resolve({ data: quizRow, error: null }),
          }),
        }),
      };
    });

    mockRpc.mockResolvedValue({
      data: null,
      error: {
        message:
          "Conflit d’horaire avec le Test « Autre Test » : au moins un groupe ou un élève ciblé est déjà programmé sur ce créneau.",
      },
    });

    await expect(
      saveQuizDraft({
        teacherId: "t1",
        title: "Test Algo",
        description: "",
        subject: "Algorithmique",
        gradeLevel: "5e",
        assessmentType: "test",
        pointsPerQuestionDefault: 2,
        passingScorePercent: 50,
        maxAttempts: 1,
        showCorrection: true,
        shuffleQuestions: true,
        availableFrom: null,
        deadlineAt: null,
        durationSeconds: null,
        scheduledStartAt: "2026-12-27T10:00:00Z",
        studentIds: [],
        classIds: ["c1"],
      }),
    ).rejects.toMatchObject({
      message: expect.stringContaining("Conflit d’horaire"),
    });

    expect(mockRpc).toHaveBeenCalledWith("check_and_save_quiz_assignments", {
      p_quiz_id: "quiz-1",
      p_class_ids: ["c1"],
      p_student_ids: [],
    });
  });
});
