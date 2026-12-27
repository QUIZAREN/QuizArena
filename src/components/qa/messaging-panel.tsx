import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MessageSquare, Plus, Send, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  PageHeader,
  Panel,
  SelectField,
  StatusBadge,
  TextField,
  type Tone,
} from "@/components/qa/kit";
import {
  CONVERSATION_CATEGORIES,
  CONVERSATION_STATUS_LABELS,
  createConversation,
  listConversationMessages,
  listMyConversations,
  markConversationRead,
  sendConversationMessage,
} from "@/lib/api/messaging";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTimeFr } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { ConversationCategory, ConversationStatus } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

function statusBadgeTone(status: ConversationStatus): Tone {
  if (status === "resolved") return "success";
  if (status === "pending") return "warning";
  if (status === "closed") return "neutral";
  return "primary";
}

export function UserMessagingView({ roleLabel }: { roleLabel: "teacher" | "student" }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<ConversationCategory>(
    roleLabel === "teacher" ? "Matière" : "Changement de groupe",
  );
  const [body, setBody] = useState("");

  const convsQuery = useQuery({
    queryKey: ["messaging", "my", profile?.id],
    queryFn: () => listMyConversations(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const conversations = convsQuery.data ?? [];
  const activeConv = conversations.find((c) => c.id === selectedId) ?? conversations[0] ?? null;

  const messagesQuery = useQuery({
    queryKey: ["messaging", "messages", activeConv?.id],
    queryFn: () => listConversationMessages(activeConv!.id),
    enabled: Boolean(activeConv?.id),
  });

  // Mark conversation as read when opened
  useEffect(() => {
    if (!activeConv || activeConv.unread_count === 0) return;
    void markConversationRead(activeConv.id).then(() => {
      void queryClient.invalidateQueries({ queryKey: ["messaging", "my", profile?.id] });
    });
  }, [activeConv, profile?.id, queryClient]);

  // Realtime updates for new messages / status changes
  useEffect(() => {
    if (!profile?.id) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`user-messaging-${profile.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["messaging", "my", profile.id] });
        if (activeConv?.id) {
          void queryClient.invalidateQueries({
            queryKey: ["messaging", "messages", activeConv.id],
          });
        }
      })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversations",
          filter: `creator_id=eq.${profile.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["messaging", "my", profile.id] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile?.id, activeConv?.id, queryClient]);

  const createMutation = useMutation({
    mutationFn: () => {
      if (!profile) throw new Error("Session introuvable.");
      return createConversation({
        creatorId: profile.id,
        creatorRole: roleLabel,
        subject,
        category,
        body,
      });
    },
    onSuccess: (created) => {
      toast.success("Message envoyé à l’administration");
      setModalOpen(false);
      setSubject("");
      setBody("");
      setSelectedId(created.id);
      void queryClient.invalidateQueries({ queryKey: ["messaging", "my", profile?.id] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const replyMutation = useMutation({
    mutationFn: () => {
      if (!profile || !activeConv) throw new Error("Conversation introuvable.");
      return sendConversationMessage({
        conversationId: activeConv.id,
        senderId: profile.id,
        senderRole: roleLabel,
        body: reply,
      });
    },
    onSuccess: () => {
      setReply("");
      void queryClient.invalidateQueries({ queryKey: ["messaging", "my", profile?.id] });
      void queryClient.invalidateQueries({ queryKey: ["messaging", "messages", activeConv?.id] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const totalUnread = conversations.reduce((s, c) => s + c.unread_count, 0);

  return (
    <>
      <PageHeader
        title="Messagerie"
        subtitle={
          totalUnread > 0
            ? `Échangez avec l’administration · ${totalUnread} message${totalUnread > 1 ? "s" : ""} non lu${totalUnread > 1 ? "s" : ""}.`
            : "Échangez directement avec l’administration (matière, groupe, support, réclamation)."
        }
        actions={
          <Dialog open={modalOpen} onOpenChange={setModalOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="size-4" /> Nouveau message
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg rounded-[16px]">
              <DialogHeader>
                <DialogTitle>Nouvelle demande à l’administration</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <SelectField
                  id="msg-category"
                  label="Catégorie"
                  value={category}
                  onValueChange={(v) => setCategory(v as ConversationCategory)}
                  options={CONVERSATION_CATEGORIES}
                />
                <TextField
                  id="msg-subject"
                  label="Objet"
                  required
                  placeholder="Ex. : Demande d’ajout de matière ou changement de groupe"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
                <div className="space-y-1.5">
                  <Label htmlFor="msg-body">Message</Label>
                  <Textarea
                    id="msg-body"
                    rows={4}
                    required
                    placeholder="Décrivez précisément votre demande…"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Annuler
                </Button>
                <Button
                  disabled={!subject.trim() || !body.trim() || createMutation.isPending}
                  onClick={() => createMutation.mutate()}
                >
                  {createMutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                  Envoyer
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      {convsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Chargement de vos conversations…
        </div>
      ) : convsQuery.isError ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {toFrenchErrorMessage(convsQuery.error)}
        </p>
      ) : conversations.length === 0 ? (
        <Panel>
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <MessageSquare className="size-10 text-muted-foreground/60" />
            <p className="mt-3 font-semibold">Aucune conversation</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Démarrez une conversation avec l’administration pour toute demande de matière,
              d’affectation, de changement de groupe ou de support.
            </p>
          </div>
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Panel title={`Mes conversations (${conversations.length})`} className="h-fit">
            <ul className="space-y-2">
              {conversations.map((c) => {
                const active = activeConv?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      className={cn(
                        "w-full cursor-pointer rounded-[11px] border p-3 text-left transition-colors",
                        active ? "border-primary bg-primary-soft/60" : "bg-card hover:bg-muted/60",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{c.subject}</span>
                        {c.unread_count > 0 ? (
                          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                            {c.unread_count}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone="neutral">{c.category}</StatusBadge>
                        <StatusBadge tone={statusBadgeTone(c.status)}>
                          {CONVERSATION_STATUS_LABELS[c.status]}
                        </StatusBadge>
                      </div>
                      <p className="mt-1.5 truncate text-xs text-muted-foreground">
                        {c.last_message_preview}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          {activeConv ? (
            <Panel
              title={activeConv.subject}
              action={
                <div className="flex items-center gap-2">
                  <StatusBadge tone="neutral">{activeConv.category}</StatusBadge>
                  <StatusBadge tone={statusBadgeTone(activeConv.status)}>
                    {CONVERSATION_STATUS_LABELS[activeConv.status]}
                  </StatusBadge>
                </div>
              }
            >
              <div className="space-y-4">
                <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                  {messagesQuery.isLoading ? (
                    <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" /> Chargement des messages…
                    </div>
                  ) : (
                    (messagesQuery.data ?? []).map((m) => {
                      const isMine = m.sender_id === profile?.id;
                      const isAction = Boolean(m.action_type);
                      return (
                        <div
                          key={m.id}
                          className={cn(
                            "rounded-[12px] border p-3 text-sm",
                            isAction
                              ? "border-success/40 bg-success-soft/50"
                              : isMine
                                ? "ml-6 border-primary/30 bg-primary-soft/35"
                                : "mr-6 bg-muted/40",
                          )}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                              {isAction ? (
                                <CheckCircle2 className="size-3.5 text-success-text" />
                              ) : null}
                              {m.sender_role === "admin" ? "Administration" : "Vous"}
                            </span>
                            <span>{formatDateTimeFr(m.created_at)}</span>
                          </div>
                          <p className="whitespace-pre-wrap">{m.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                {activeConv.status === "closed" ? (
                  <p className="flex items-center gap-2 rounded-[10px] border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <ShieldAlert className="size-4 shrink-0" />
                    Cette conversation est fermée par l’administration. Ouvrez une nouvelle
                    conversation si besoin.
                  </p>
                ) : (
                  <form
                    className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-end"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!reply.trim()) return;
                      replyMutation.mutate();
                    }}
                  >
                    <div className="flex-1">
                      <Label htmlFor="user-reply" className="sr-only">
                        Répondre
                      </Label>
                      <Textarea
                        id="user-reply"
                        rows={2}
                        placeholder="Écrire une réponse à l’administration…"
                        value={reply}
                        onChange={(e) => setReply(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={!reply.trim() || replyMutation.isPending}>
                      {replyMutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                      Envoyer
                    </Button>
                  </form>
                )}
              </div>
            </Panel>
          ) : null}
        </div>
      )}
    </>
  );
}
