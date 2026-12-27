import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DataTable,
  FilterPills,
  PageHeader,
  StatusBadge,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listTeacherAccounts,
  listTeacherSubjects,
  removeTeacherSubject,
  reviewTeacherAccount,
  upsertTeacherSubjectStatus,
} from "@/lib/api/auth";
import { useAuth } from "@/lib/auth/auth-context";
import { SUBJECTS } from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";
import type { AccountStatus, TeacherSubjectRow } from "@/lib/supabase/database.types";

export const Route = createFileRoute("/admin/enseignants")({
  head: () => seo("Teacher Approval", "Approve, reject, or suspend teacher accounts."),
  component: AdminEnseignants,
});

const FILTER_KEYS = ["all", "pending", "approved", "rejected", "suspended"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function AdminEnseignants() {
  const queryClient = useQueryClient();
  const { profile: adminProfile } = useAuth();
  const { dict, format, formatDateTime, formatStatus, formatError } = useI18n();
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [addSubjectFor, setAddSubjectFor] = useState<Record<string, string>>({});

  const teachersQuery = useQuery({
    queryKey: ["admin", "teachers"],
    queryFn: listTeacherAccounts,
  });

  const subjectsQuery = useQuery({
    queryKey: ["admin", "teacher-subjects"],
    queryFn: () => listTeacherSubjects(),
  });

  const subjectMutation = useMutation({
    mutationFn: async ({
      teacherId,
      subject,
      status,
    }: {
      teacherId: string;
      subject: string;
      status: "approved" | "rejected";
    }) => upsertTeacherSubjectStatus(teacherId, subject, status, adminProfile?.id),
    onSuccess: () => {
      toast.success("Matière mise à jour");
      void queryClient.invalidateQueries({ queryKey: ["admin", "teacher-subjects"] });
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const deleteSubjectMutation = useMutation({
    mutationFn: removeTeacherSubject,
    onSuccess: () => {
      toast.success("Matière retirée");
      void queryClient.invalidateQueries({ queryKey: ["admin", "teacher-subjects"] });
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: AccountStatus }) =>
      reviewTeacherAccount(id, decision),
    onSuccess: (updated) => {
      toast.success(
        format(dict.admin.updatedToast, {
          name: updated.full_name,
          status: formatStatus(updated.account_status),
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "teachers"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "teacher-subjects"] });
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const filterLabels: Record<FilterKey, string> = {
    all: dict.common.all,
    pending: dict.statuses.pending,
    approved: dict.statuses.approved,
    rejected: dict.statuses.rejected,
    suspended: dict.statuses.suspended,
  };
  const labelToKey = new Map<string, FilterKey>(FILTER_KEYS.map((k) => [filterLabels[k], k]));

  const subjectsByTeacher = new Map<string, TeacherSubjectRow[]>();
  for (const row of subjectsQuery.data ?? []) {
    const list = subjectsByTeacher.get(row.teacher_id) ?? [];
    list.push(row);
    subjectsByTeacher.set(row.teacher_id, list);
  }

  const rows = (teachersQuery.data ?? []).filter(
    (t) => filter === "all" || t.account_status === filter,
  );

  return (
    <>
      <PageHeader title={dict.admin.title} subtitle={dict.admin.subtitle} />
      <div className="mb-4">
        <FilterPills
          label={dict.admin.filterLabel}
          options={FILTER_KEYS.map((k) => filterLabels[k])}
          value={filterLabels[filter]}
          onChange={(val) => setFilter(labelToKey.get(val) ?? "all")}
        />
      </div>

      {teachersQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {dict.admin.loading}
        </div>
      ) : teachersQuery.isError ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {formatError(teachersQuery.error)}
        </p>
      ) : (
        <DataTable minWidth={720}>
          <thead>
            <tr>
              <th className={thCls}>{dict.admin.colTeacher}</th>
              <th className={thCls}>{dict.admin.colSubject}</th>
              <th className={thCls}>{dict.admin.colStatus}</th>
              <th className={thCls}>{dict.admin.colSignup}</th>
              <th className={thCls}>
                <span className="sr-only">{dict.common.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td className={tdCls}>
                  <span className="block font-medium">{t.full_name}</span>
                  <span className="block text-sm text-muted-foreground">{t.email}</span>
                </td>
                <td className={tdCls}>
                  {(() => {
                    const list = subjectsByTeacher.get(t.id) ?? [];
                    const existingNames = new Set(list.map((s) => s.subject));
                    const available = SUBJECTS.filter((s) => !existingNames.has(s));
                    const picked = addSubjectFor[t.id] ?? available[0] ?? "";
                    return (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {list.length > 0 ? (
                            list.map((s) => (
                              <span
                                key={s.id}
                                className="inline-flex items-center gap-1 rounded-full border bg-card px-2.5 py-0.5 text-xs"
                              >
                                <span className="font-medium">{s.subject}</span>
                                <StatusBadge tone={statusTone(s.status)}>
                                  {formatStatus(s.status)}
                                </StatusBadge>
                                {s.status !== "approved" ? (
                                  <button
                                    type="button"
                                    title="Valider cette matière"
                                    onClick={() =>
                                      subjectMutation.mutate({
                                        teacherId: t.id,
                                        subject: s.subject,
                                        status: "approved",
                                      })
                                    }
                                    className="cursor-pointer rounded p-0.5 text-success-text hover:bg-success-soft"
                                  >
                                    <Check className="size-3" />
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  title="Retirer cette matière"
                                  onClick={() => deleteSubjectMutation.mutate(s.id)}
                                  className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-danger-soft hover:text-danger-text"
                                >
                                  <X className="size-3" />
                                </button>
                              </span>
                            ))
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              {t.subject ?? "—"}
                            </span>
                          )}
                        </div>
                        {available.length > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <Select
                              value={picked}
                              onValueChange={(val) =>
                                setAddSubjectFor((prev) => ({ ...prev, [t.id]: val }))
                              }
                            >
                              <SelectTrigger className="h-7 w-44 text-xs">
                                <SelectValue placeholder="Ajouter matière" />
                              </SelectTrigger>
                              <SelectContent>
                                {available.map((subj) => (
                                  <SelectItem key={subj} value={subj}>
                                    {subj}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              disabled={!picked || subjectMutation.isPending}
                              onClick={() =>
                                picked &&
                                subjectMutation.mutate({
                                  teacherId: t.id,
                                  subject: picked,
                                  status: "approved",
                                })
                              }
                            >
                              <Plus className="size-3" /> Ajouter
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })()}
                </td>
                <td className={tdCls}>
                  <StatusBadge tone={statusTone(t.account_status)}>
                    {formatStatus(t.account_status)}
                  </StatusBadge>
                </td>
                <td className={`${tdCls} text-sm text-muted-foreground`}>
                  {formatDateTime(t.created_at)}
                </td>
                <td className={`${tdCls} text-right`}>
                  <div className="inline-flex flex-wrap justify-end gap-2">
                    {t.account_status !== "approved" ? (
                      <Button
                        size="sm"
                        disabled={reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate({ id: t.id, decision: "approved" })}
                      >
                        <Check strokeWidth={1.75} /> {dict.admin.approve}
                      </Button>
                    ) : null}
                    {t.account_status === "pending" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate({ id: t.id, decision: "rejected" })}
                      >
                        <X strokeWidth={1.75} /> {dict.admin.reject}
                      </Button>
                    ) : null}
                    {t.account_status === "approved" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate({ id: t.id, decision: "suspended" })}
                      >
                        {dict.admin.suspend}
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  {dict.admin.empty}
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      )}
    </>
  );
}
