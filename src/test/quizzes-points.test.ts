import { beforeEach, describe, expect, it, vi } from "vitest";

type UpdateCall = { table: string; payload: Record<string, unknown>; eq: [string, unknown][] };

const mockState: {
  existingPoints: number;
  updates: UpdateCall[];
} = {
  existingPoints: 2,
  updates: [],
};

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: { points_per_question_default: mockState.existingPoints },
            error: null,
          }),
        }),
      }),
      update: (payload: Record<string, unknown>) => {
        const call: UpdateCall = { table, payload, eq: [] };
        mockState.updates.push(call);
        const chain = {
          eq: (col: string, val: unknown) => {
            call.eq.push([col, val]);
            return Object.assign(Promise.resolve({ error: null }), {
              select: () =>
                Object.assign(Promise.resolve({ data: [{ id: val, ...payload }], error: null }), {
                  single: async () => ({
                    data: { id: val, ...payload },
                    error: null,
                  }),
                }),
            });
          },
        };
        return chain;
      },
      delete: () => ({
        eq: async () => ({ error: null }),
      }),
      insert: async () => ({ error: null }),
    }),
    rpc: async () => ({ data: null, error: null }),
  }),
}));

import { saveQuizDraft, updateQuizQuestionPoints } from "@/lib/api/quizzes";

const baseInput = {
  quizId: "quiz-1",
  teacherId: "teacher-1",
  title: "Algèbre",
  description: "Quiz test",
  subject: "Mathématiques",
  gradeLevel: "3ème",
  assessmentType: "revision" as const,
  passingScorePercent: 50,
  maxAttempts: 1,
  showCorrection: true,
  shuffleQuestions: false,
  availableFrom: null,
  deadlineAt: null,
  durationSeconds: null,
  scheduledStartAt: null,
  studentIds: [],
  classIds: [],
};

describe("quiz points synchronization", () => {
  beforeEach(() => {
    mockState.existingPoints = 2;
    mockState.updates = [];
  });

  it("syncs quiz_questions.points when points_per_question_default changes from 2 to 5", async () => {
    await saveQuizDraft({ ...baseInput, pointsPerQuestionDefault: 5 });

    const quizUpdate = mockState.updates.find((u) => u.table === "quizzes");
    const qqUpdate = mockState.updates.find((u) => u.table === "quiz_questions");

    expect(quizUpdate?.payload["points_per_question_default"]).toBe(5);
    expect(qqUpdate).toEqual({
      table: "quiz_questions",
      payload: { points: 5 },
      eq: [["quiz_id", "quiz-1"]],
    });
  });

  it("syncs quiz_questions.points when changed to another value (5 to 3)", async () => {
    mockState.existingPoints = 5;
    await saveQuizDraft({ ...baseInput, pointsPerQuestionDefault: 3 });

    const qqUpdate = mockState.updates.find((u) => u.table === "quiz_questions");
    expect(qqUpdate).toEqual({
      table: "quiz_questions",
      payload: { points: 3 },
      eq: [["quiz_id", "quiz-1"]],
    });
  });

  it("does not overwrite quiz_questions.points when points_per_question_default is unchanged", async () => {
    mockState.existingPoints = 2;
    await saveQuizDraft({ ...baseInput, pointsPerQuestionDefault: 2 });

    const qqUpdate = mockState.updates.find((u) => u.table === "quiz_questions");
    expect(qqUpdate).toBeUndefined();
  });

  it("updates a single quiz_question's points via updateQuizQuestionPoints", async () => {
    await updateQuizQuestionPoints("qq-42", 4);

    expect(mockState.updates).toEqual([
      {
        table: "quiz_questions",
        payload: { points: 4 },
        eq: [["id", "qq-42"]],
      },
    ]);
  });
});
