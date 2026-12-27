import { afterEach, describe, expect, it, vi } from "vitest";

const { mockFrom, mockSignUp } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockSignUp: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    from: mockFrom,
    auth: {
      signUp: mockSignUp,
    },
  }),
}));

import { signUpWithEmail, updateOwnProfile, upsertTeacherSubjectStatus } from "@/lib/api/auth";
import { assignTeacherClassSubject, removeTeacherClassSubject } from "@/lib/api/classes";

afterEach(() => {
  vi.clearAllMocks();
});

describe("Teacher multi-subject and class assignments", () => {
  it("sends multiple subjects in signUpWithEmail metadata", async () => {
    mockSignUp.mockResolvedValue({ data: { user: { id: "t1" }, session: null }, error: null });

    await signUpWithEmail({
      email: "teacher@estin.dz",
      password: "Password123!",
      fullName: "Prof Test",
      role: "teacher",
      subjects: ["Algorithmique", "Bases de données", "Algorithmique"],
    });

    expect(mockSignUp).toHaveBeenCalledWith({
      email: "teacher@estin.dz",
      password: "Password123!",
      options: {
        data: {
          full_name: "Prof Test",
          role: "teacher",
          subject: "Algorithmique",
          subjects: ["Algorithmique", "Bases de données"],
        },
      },
    });
  });

  it("updates only full_name in updateOwnProfile without modifying subject", async () => {
    const single = vi.fn().mockResolvedValue({
      data: { id: "t1", full_name: "Nouveau Nom" },
      error: null,
    });
    const select = vi.fn().mockReturnValue({ single });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn().mockReturnValue({ eq });

    mockFrom.mockReturnValue({ update });

    await updateOwnProfile("t1", { full_name: "  Nouveau Nom  " });
    expect(update).toHaveBeenCalledWith({ full_name: "Nouveau Nom" });
    expect(eq).toHaveBeenCalledWith("id", "t1");
  });

  it("manages teacher_subjects and teacher_class_subjects via Supabase", async () => {
    const singleUpsert = vi.fn().mockResolvedValue({
      data: { id: "ts1", teacher_id: "t1", subject: "Algorithmique", status: "approved" },
      error: null,
    });
    const selectUpsert = vi.fn().mockReturnValue({ single: singleUpsert });
    const upsert = vi.fn().mockReturnValue({ select: selectUpsert });
    const insert = vi.fn().mockResolvedValue({ error: null });
    const eqDelete = vi.fn().mockResolvedValue({ error: null });
    const del = vi.fn().mockReturnValue({ eq: eqDelete });

    mockFrom.mockImplementation((table: string) => {
      if (table === "teacher_subjects") return { upsert };
      if (table === "teacher_class_subjects") return { insert, delete: del };
      throw new Error(`Unexpected table ${table}`);
    });

    const ts = await upsertTeacherSubjectStatus("t1", "Algorithmique", "approved", "admin-1");
    expect(ts.status).toBe("approved");

    await assignTeacherClassSubject("c1", "t1", "Algorithmique");
    expect(insert).toHaveBeenCalledWith({
      class_id: "c1",
      teacher_id: "t1",
      subject: "Algorithmique",
    });

    await removeTeacherClassSubject("tcs-1");
    expect(eqDelete).toHaveBeenCalledWith("id", "tcs-1");
  });
});
