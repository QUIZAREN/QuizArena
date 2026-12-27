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
  CONVERSATION_CATEGORIES,
  createConversation,
  executeAdminConversationAction,
  markConversationRead,
  sendConversationMessage,
} from "@/lib/api/messaging";

afterEach(() => {
  vi.clearAllMocks();
});

describe("Unified internal messaging API", () => {
  it("exposes all 6 required conversation categories", () => {
    expect(CONVERSATION_CATEGORIES).toEqual([
      "Matière",
      "Affectation",
      "Changement de groupe",
      "Problème technique",
      "Réclamation",
      "Autre",
    ]);
  });

  it("creates a conversation and initial message in Supabase", async () => {
    const convRow = {
      id: "conv-1",
      creator_id: "t1",
      creator_role: "teacher",
      subject: "Ajout matière",
      category: "Matière",
      status: "open",
      metadata: {},
      last_message_at: "2026-12-27T05:00:00Z",
      last_message_preview: "Bonjour",
      resolved_by: null,
      resolved_at: null,
      created_at: "2026-12-27T05:00:00Z",
      updated_at: "2026-12-27T05:00:00Z",
    };

    const singleConv = vi.fn().mockResolvedValue({ data: convRow, error: null });
    const selectConv = vi.fn().mockReturnValue({ single: singleConv });
    const insertConv = vi.fn().mockReturnValue({ select: selectConv });
    const insertMsg = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockImplementation((table: string) => {
      if (table === "conversations") return { insert: insertConv };
      if (table === "messages") return { insert: insertMsg };
      throw new Error(`Unexpected table ${table}`);
    });

    const res = await createConversation({
      creatorId: "t1",
      creatorRole: "teacher",
      subject: "  Ajout matière  ",
      category: "Matière",
      body: "  Bonjour  ",
    });

    expect(res.id).toBe("conv-1");
    expect(insertMsg).toHaveBeenCalledWith({
      conversation_id: "conv-1",
      sender_id: "t1",
      sender_role: "teacher",
      body: "Bonjour",
    });
  });

  it("sends replies, marks conversations read, and executes admin actions via RPC", async () => {
    const singleMsg = vi.fn().mockResolvedValue({
      data: { id: "m2", conversation_id: "conv-1", body: "Réponse" },
      error: null,
    });
    const selectMsg = vi.fn().mockReturnValue({ single: singleMsg });
    const insertMsg = vi.fn().mockReturnValue({ select: selectMsg });
    mockFrom.mockReturnValue({ insert: insertMsg });

    await sendConversationMessage({
      conversationId: "conv-1",
      senderId: "admin-1",
      senderRole: "admin",
      body: "Réponse",
    });
    expect(insertMsg).toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await markConversationRead("conv-1");
    expect(mockRpc).toHaveBeenCalledWith("mark_conversation_read", {
      p_conversation_id: "conv-1",
    });

    mockRpc.mockResolvedValueOnce({
      data: { id: "conv-1", status: "resolved" },
      error: null,
    });
    const updated = await executeAdminConversationAction("conv-1", "approve_subject", {
      subject: "Logique",
    });
    expect(updated.status).toBe("resolved");
    expect(mockRpc).toHaveBeenCalledWith("admin_execute_conversation_action", {
      p_conversation_id: "conv-1",
      p_action_type: "approve_subject",
      p_payload: { subject: "Logique" },
    });
  });
});
