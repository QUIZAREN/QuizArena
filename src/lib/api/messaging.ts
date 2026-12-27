import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  ConversationCategory,
  ConversationRow,
  ConversationStatus,
  MessageRow,
  UserRole,
} from "@/lib/supabase/database.types";

export const CONVERSATION_CATEGORIES: readonly ConversationCategory[] = [
  "Matière",
  "Affectation",
  "Changement de groupe",
  "Problème technique",
  "Réclamation",
  "Autre",
] as const;

export const CONVERSATION_STATUS_LABELS: Record<ConversationStatus, string> = {
  open: "Ouverte",
  pending: "En attente",
  resolved: "Résolue",
  closed: "Fermée",
};

export interface ConversationWithMeta extends ConversationRow {
  creator_name: string;
  creator_email: string;
  unread_count: number;
}

export async function listMyConversations(userId: string): Promise<ConversationWithMeta[]> {
  const supabase = getSupabaseClient();
  const { data: convs, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("creator_id", userId)
    .order("last_message_at", { ascending: false });
  if (error) throw error;

  const list = (convs ?? []) as ConversationRow[];
  if (list.length === 0) return [];

  const { data: unreadRows, error: uErr } = await supabase
    .from("messages")
    .select("conversation_id")
    .in(
      "conversation_id",
      list.map((c) => c.id),
    )
    .eq("is_read_by_creator", false);
  if (uErr) throw uErr;

  const unreadMap = new Map<string, number>();
  for (const row of unreadRows ?? []) {
    unreadMap.set(row.conversation_id, (unreadMap.get(row.conversation_id) ?? 0) + 1);
  }

  return list.map((c) => ({
    ...c,
    creator_name: "",
    creator_email: "",
    unread_count: unreadMap.get(c.id) ?? 0,
  }));
}

export async function listAdminConversations(): Promise<ConversationWithMeta[]> {
  const supabase = getSupabaseClient();
  const { data: convs, error } = await supabase
    .from("conversations")
    .select("*")
    .order("last_message_at", { ascending: false });
  if (error) throw error;

  const list = (convs ?? []) as ConversationRow[];
  if (list.length === 0) return [];

  const creatorIds = Array.from(new Set(list.map((c) => c.creator_id)));
  const [profilesRes, unreadRes] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").in("id", creatorIds),
    supabase
      .from("messages")
      .select("conversation_id")
      .in(
        "conversation_id",
        list.map((c) => c.id),
      )
      .eq("is_read_by_admin", false),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  if (unreadRes.error) throw unreadRes.error;

  const pMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
  const unreadMap = new Map<string, number>();
  for (const row of unreadRes.data ?? []) {
    unreadMap.set(row.conversation_id, (unreadMap.get(row.conversation_id) ?? 0) + 1);
  }

  return list.map((c) => {
    const p = pMap.get(c.creator_id);
    return {
      ...c,
      creator_name: p?.full_name ?? "Utilisateur",
      creator_email: p?.email ?? "",
      unread_count: unreadMap.get(c.id) ?? 0,
    };
  });
}

export async function listConversationMessages(conversationId: string): Promise<MessageRow[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as MessageRow[];
}

export async function createConversation(input: {
  creatorId: string;
  creatorRole: "teacher" | "student";
  subject: string;
  category: ConversationCategory;
  body: string;
  metadata?: Record<string, unknown>;
}): Promise<ConversationRow> {
  const supabase = getSupabaseClient();
  const { data: conv, error } = await supabase
    .from("conversations")
    .insert({
      creator_id: input.creatorId,
      creator_role: input.creatorRole,
      subject: input.subject.trim(),
      category: input.category,
      status: "open",
      metadata: input.metadata ?? {},
      last_message_preview: input.body.trim().slice(0, 140),
    })
    .select("*")
    .single();
  if (error) throw error;

  const { error: msgErr } = await supabase.from("messages").insert({
    conversation_id: conv.id,
    sender_id: input.creatorId,
    sender_role: input.creatorRole,
    body: input.body.trim(),
  });
  if (msgErr) throw msgErr;

  return conv as ConversationRow;
}

export async function sendConversationMessage(input: {
  conversationId: string;
  senderId: string;
  senderRole: UserRole;
  body: string;
}): Promise<MessageRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: input.conversationId,
      sender_id: input.senderId,
      sender_role: input.senderRole,
      body: input.body.trim(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as MessageRow;
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("mark_conversation_read", {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export async function updateConversationStatus(
  conversationId: string,
  status: ConversationStatus,
  adminId?: string,
): Promise<ConversationRow> {
  const supabase = getSupabaseClient();
  const isResolving = status === "resolved" || status === "closed";
  const { data, error } = await supabase
    .from("conversations")
    .update({
      status,
      resolved_by: isResolving ? (adminId ?? null) : null,
      resolved_at: isResolving ? new Date().toISOString() : null,
    })
    .eq("id", conversationId)
    .select("*")
    .single();
  if (error) throw error;
  return data as ConversationRow;
}

export type AdminConversationActionType =
  "approve_subject" | "assign_class_subject" | "transfer_student_group" | "resolve_issue";

export async function executeAdminConversationAction(
  conversationId: string,
  actionType: AdminConversationActionType,
  payload: Record<string, unknown> = {},
): Promise<ConversationRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("admin_execute_conversation_action", {
    p_conversation_id: conversationId,
    p_action_type: actionType,
    p_payload: payload,
  });
  if (error) throw error;
  return data as ConversationRow;
}
