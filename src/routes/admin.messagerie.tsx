import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  FolderSync,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, StatusBadge, type Tone } from "@/components/qa/kit";
import { listAdminClasses } from "@/lib/api/classes";
import {
  CONVERSATION_CATEGORIES,
  CONVERSATION_STATUS_LABELS,
  executeAdminConversationAction,
  listAdminConversations,
  listConversationMessages,
  markConversationRead,
  sendConversationMessage,
  updateConversationStatus,
  type AdminConversationActionType,
} from "@/lib/api/messaging";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTimeFr, SUBJECTS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { ConversationStatus } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/messagerie")({
  head: () =>
    seo("Messagerie (Admin)", "Boîte de réception centralisée et actions administratives."),
  component: AdminMessagerie,
});

function statusBadgeTone(status: ConversationStatus): Tone {
  if (status === "resolved") return "success";
  if (status === "pending") return "warning";
  if (status === "closed") return "neutral";
  return "primary";
}

function AdminMessagerie() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState("Tous");
  const [categoryFilter, setCategoryFilter] = useState("Toutes");
  const [statusFilter, setStatusFilter] = useState("Tous");
  const [search, setSearch] = useState("");
  const [reply, setReply] = useState("");

  // Quick administrative action states
  const [actionSubject, setActionSubject] = useState<string>(SUBJECTS[0]);
  const [actionClassId, setActionClassId] = useState<string>("");

  const convsQuery = useQuery({
    queryKey: ["messaging", "admin"],
    queryFn: listAdminConversations,
  });

  const classesQuery = useQuery({
    queryKey: ["admin", "classes"],
    queryFn: listAdminClasses,
  });

  const classes = classesQuery.data ?? [];
  useEffect(() => {
    if (classes.length > 0 && !actionClassId) {
      setActionClassId(classes[0]!.id);
    }
  }, [classes, actionClassId]);

  const allConversations = convsQuery.data ?? [];
  const filtered = allConversations.filter((c) => {
    if (roleFilter === "Enseignant" && c.creator_role !== "teacher") return false;
    if (roleFilter === "Élève" && c.creator_role !== "student") return false;
    if (categoryFilter !== "Toutes" && c.category !== categoryFilter) return false;
    if (statusFilter !== "Tous" && CONVERSATION_STATUS_LABELS[c.status] !== statusFilter) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.subject.toLowerCase().includes(q) ||
      c.creator_name.toLowerCase().includes(q) ||
      c.creator_email.toLowerCase().includes(q) ||
      c.last_message_preview.toLowerCase().includes(q)
    );
  });

  const activeConv = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const messagesQuery = useQuery({
    queryKey: ["messaging", "messages", activeConv?.id],
    queryFn: () => listConversationMessages(activeConv!.id),
    enabled: Boolean(activeConv?.id),
  });

  useEffect(() => {
    if (!activeConv || activeConv.unread_count === 0) return;
    void markConversationRead(activeConv.id).then(() => {
      void queryClient.invalidateQueries({ queryKey: ["messaging", "admin"] });
    });
  }, [activeConv, queryClient]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel("admin-messaging")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["messaging", "admin"] });
        if (activeConv?.id) {
          void queryClient.invalidateQueries({
            queryKey: ["messaging", "messages", activeConv.id],
          });
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["messaging", "admin"] });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeConv?.id, queryClient]);

  const replyMutation = useMutation({
    mutationFn: () => {
      if (!profile || !activeConv) throw new Error("Conversation introuvable.");
      return sendConversationMessage({
        conversationId: activeConv.id,
        senderId: profile.id,
        senderRole: "admin",
        body: reply,
      });
    },
    onSuccess: () => {
      setReply("");
      void queryClient.invalidateQueries({ queryKey: ["messaging", "admin"] });
      void queryClient.invalidateQueries({ queryKey: ["messaging", "messages", activeConv?.id] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ConversationStatus }) =>
      updateConversationStatus(id, status, profile?.id),
    onSuccess: (updated) => {
      toast.success(`Conversation marquée « ${CONVERSATION_STATUS_LABELS[updated.status]} »`);
      void queryClient.invalidateQueries({ queryKey: ["messaging", "admin"] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const actionMutation = useMutation({
    mutationFn: ({
      actionType,
      payload,
    }: {
      actionType: AdminConversationActionType;
      payload: Record<string, unknown>;
    }) => {
      if (!activeConv) throw new Error("Conversation introuvable.");
      return executeAdminConversationAction(activeConv.id, actionType, payload);
    },
    onSuccess: () => {
      toast.success("Action administrative exécutée et enregistrée");
      void queryClient.invalidateQueries({ queryKey: ["messaging", "admin"] });
      void queryClient.invalidateQueries({ queryKey: ["messaging", "messages", activeConv?.id] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "classes"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "teacher-subjects"] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const totalUnread = allConversations.reduce((s, c) => s + c.unread_count, 0);

  return (
    <>
      <PageHeader
        title="Boîte de réception (Messagerie)"
        subtitle={`${allConversations.length} conversation${allConversations.length > 1 ? "s" : ""} · ${totalUnread} non lue${totalUnread > 1 ? "s" : ""}`}
      />

      <div className="mb-5 grid gap-3 rounded-[14px] border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="inbox-search">Rechercher</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="inbox-search"
              placeholder="Nom, e-mail, objet…"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <SelectField
          id="inbox-role"
          label="Rôle"
          value={roleFilter}
          onValueChange={setRoleFilter}
          options={["Tous", "Enseignant", "Élève"]}
        />
        <SelectField
          id="inbox-category"
          label="Catégorie"
          value={categoryFilter}
          onValueChange={setCategoryFilter}
          options={["Toutes", ...CONVERSATION_CATEGORIES]}
        />
        <SelectField
          id="inbox-status"
          label="Statut"
          value={statusFilter}
          onValueChange={setStatusFilter}
          options={["Tous", "Ouverte", "En attente", "Résolue", "Fermée"]}
        />
      </div>

      {convsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Chargement de la messagerie…
        </div>
      ) : convsQuery.isError ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {toFrenchErrorMessage(convsQuery.error)}
        </p>
      ) : filtered.length === 0 ? (
        <Panel>
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <MessageSquare className="size-10 text-muted-foreground/60" />
            <p className="mt-3 font-semibold">Aucune conversation trouvée</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Modifiez les filtres ou attendez les demandes des utilisateurs.
            </p>
          </div>
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Panel title={`Conversations (${filtered.length})`} className="h-fit">
            <ul className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
              {filtered.map((c) => {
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
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {c.creator_name} ({c.creator_role === "teacher" ? "Enseignant" : "Élève"})
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone="neutral">{c.category}</StatusBadge>
                        <StatusBadge tone={statusBadgeTone(c.status)}>
                          {CONVERSATION_STATUS_LABELS[c.status]}
                        </StatusBadge>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          {activeConv ? (
            <div className="space-y-5">
              <Panel
                title={activeConv.subject}
                action={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone="neutral">{activeConv.category}</StatusBadge>
                    <StatusBadge tone={statusBadgeTone(activeConv.status)}>
                      {CONVERSATION_STATUS_LABELS[activeConv.status]}
                    </StatusBadge>
                    {activeConv.status !== "resolved" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({ id: activeConv.id, status: "resolved" })
                        }
                      >
                        <CheckCircle2 className="size-3.5" /> Résoudre
                      </Button>
                    ) : null}
                    {activeConv.status !== "closed" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({ id: activeConv.id, status: "closed" })
                        }
                      >
                        <Lock className="size-3.5" /> Fermer
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate({ id: activeConv.id, status: "open" })}
                      >
                        <RotateCcw className="size-3.5" /> Rouvrir
                      </Button>
                    )}
                  </div>
                }
              >
                <div className="mb-3 rounded-[10px] bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Expéditeur :{" "}
                  <strong className="text-foreground">{activeConv.creator_name}</strong> (
                  {activeConv.creator_email}) · Rôle :{" "}
                  <strong className="text-foreground">
                    {activeConv.creator_role === "teacher" ? "Enseignant" : "Élève"}
                  </strong>
                </div>

                <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
                  {messagesQuery.isLoading ? (
                    <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" /> Chargement…
                    </div>
                  ) : (
                    (messagesQuery.data ?? []).map((m) => {
                      const isAdminMsg = m.sender_role === "admin";
                      const isAction = Boolean(m.action_type);
                      return (
                        <div
                          key={m.id}
                          className={cn(
                            "rounded-[12px] border p-3 text-sm",
                            isAction
                              ? "border-success/40 bg-success-soft/50"
                              : isAdminMsg
                                ? "ml-6 border-primary/30 bg-primary-soft/35"
                                : "mr-6 bg-muted/35",
                          )}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">
                              {isAdminMsg ? "Administration" : activeConv.creator_name}
                            </span>
                            <span>{formatDateTimeFr(m.created_at)}</span>
                          </div>
                          <p className="whitespace-pre-wrap">{m.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  className="mt-4 flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!reply.trim()) return;
                    replyMutation.mutate();
                  }}
                >
                  <div className="flex-1">
                    <Label htmlFor="admin-reply" className="sr-only">
                      Répondre
                    </Label>
                    <Textarea
                      id="admin-reply"
                      rows={2}
                      placeholder="Répondre à l’utilisateur…"
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                    />
                  </div>
                  <Button type="submit" disabled={!reply.trim() || replyMutation.isPending}>
                    {replyMutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                    Répondre
                  </Button>
                </form>
              </Panel>

              {/* Embedded Administrative Actions from Conversation */}
              <Panel title="Actions administratives directes">
                <div className="grid gap-4 sm:grid-cols-2">
                  {activeConv.creator_role === "teacher" ? (
                    <>
                      <div className="space-y-3 rounded-[11px] border p-3.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Valider une matière pour cet enseignant
                        </p>
                        <SelectField
                          id="action-subject-only"
                          label="Matière"
                          value={actionSubject}
                          onValueChange={setActionSubject}
                          options={SUBJECTS}
                        />
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={actionMutation.isPending}
                          onClick={() =>
                            actionMutation.mutate({
                              actionType: "approve_subject",
                              payload: { subject: actionSubject },
                            })
                          }
                        >
                          <ShieldCheck className="size-4" /> Approuver la matière
                        </Button>
                      </div>

                      <div className="space-y-3 rounded-[11px] border p-3.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Affecter à un groupe + matière
                        </p>
                        <SelectField
                          id="action-class-id"
                          label="Groupe"
                          value={
                            classes.find((c) => c.id === actionClassId)?.name ??
                            classes[0]?.name ??
                            ""
                          }
                          onValueChange={(name) => {
                            const found = classes.find((c) => c.name === name);
                            if (found) setActionClassId(found.id);
                          }}
                          options={classes.map((c) => c.name)}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          disabled={!actionClassId || actionMutation.isPending}
                          onClick={() =>
                            actionMutation.mutate({
                              actionType: "assign_class_subject",
                              payload: { class_id: actionClassId, subject: actionSubject },
                            })
                          }
                        >
                          <FolderSync className="size-4" /> Affecter ({actionSubject})
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3 rounded-[11px] border p-3.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Transférer l’élève vers un groupe
                      </p>
                      <SelectField
                        id="action-transfer-class"
                        label="Nouveau groupe"
                        value={
                          classes.find((c) => c.id === actionClassId)?.name ??
                          classes[0]?.name ??
                          ""
                        }
                        onValueChange={(name) => {
                          const found = classes.find((c) => c.name === name);
                          if (found) setActionClassId(found.id);
                        }}
                        options={classes.map((c) => c.name)}
                      />
                      <Button
                        size="sm"
                        className="w-full"
                        disabled={!actionClassId || actionMutation.isPending}
                        onClick={() =>
                          actionMutation.mutate({
                            actionType: "transfer_student_group",
                            payload: { class_id: actionClassId },
                          })
                        }
                      >
                        <FolderSync className="size-4" /> Transférer l’élève
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-col justify-between space-y-3 rounded-[11px] border p-3.5">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Clôture / Résolution
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Enregistre la résolution officielle dans l’historique de la conversation.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionMutation.isPending}
                      onClick={() =>
                        actionMutation.mutate({
                          actionType: "resolve_issue",
                          payload: {},
                        })
                      }
                    >
                      <CheckCircle2 className="size-4" /> Marquer comme résolu
                    </Button>
                  </div>
                </div>
              </Panel>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
