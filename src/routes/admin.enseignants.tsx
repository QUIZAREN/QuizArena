import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, X } from "lucide-react";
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
import { listTeacherAccounts, reviewTeacherAccount } from "@/lib/api/auth";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";
import type { AccountStatus } from "@/lib/supabase/database.types";

export const Route = createFileRoute("/admin/enseignants")({
  head: () => seo("Teacher Approval", "Approve, reject, or suspend teacher accounts."),
  component: AdminEnseignants,
});

const FILTER_KEYS = ["all", "pending", "approved", "rejected", "suspended"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function AdminEnseignants() {
  const queryClient = useQueryClient();
  const { dict, format, formatDateTime, formatStatus, formatError } = useI18n();
  const [filter, setFilter] = useState<FilterKey>("pending");

  const teachersQuery = useQuery({
    queryKey: ["admin", "teachers"],
    queryFn: listTeacherAccounts,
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
                <td className={tdCls}>{t.subject ?? "—"}</td>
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
