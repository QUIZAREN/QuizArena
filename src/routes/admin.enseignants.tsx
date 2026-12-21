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
import { formatDateTimeFr } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import type { AccountStatus } from "@/lib/supabase/database.types";

export const Route = createFileRoute("/admin/enseignants")({
  head: () =>
    seo("Validation des enseignants", "Approuvez, refusez ou suspendez les comptes enseignants."),
  component: AdminEnseignants,
});

const statusLabel: Record<AccountStatus, string> = {
  pending: "En attente",
  approved: "Approuvé",
  rejected: "Refusé",
  suspended: "Suspendu",
};

const filterOptions = ["Tous", "En attente", "Approuvé", "Refusé", "Suspendu"] as const;

function AdminEnseignants() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<string>("En attente");

  const teachersQuery = useQuery({
    queryKey: ["admin", "teachers"],
    queryFn: listTeacherAccounts,
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: AccountStatus }) =>
      reviewTeacherAccount(id, decision),
    onSuccess: (updated) => {
      toast.success(`Compte de ${updated.full_name} : ${statusLabel[updated.account_status]}.`);
      void queryClient.invalidateQueries({ queryKey: ["admin", "teachers"] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const rows = (teachersQuery.data ?? []).filter(
    (t) => filter === "Tous" || statusLabel[t.account_status] === filter,
  );

  return (
    <>
      <PageHeader
        title="Comptes enseignants"
        subtitle="Les nouveaux enseignants restent en attente jusqu’à validation manuelle."
      />
      <div className="mb-4">
        <FilterPills
          label="Filtrer par statut"
          options={filterOptions}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {teachersQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement des comptes…
        </div>
      ) : teachersQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(teachersQuery.error)}
        </p>
      ) : (
        <DataTable minWidth={720}>
          <thead>
            <tr>
              <th className={thCls}>Enseignant</th>
              <th className={thCls}>Matière</th>
              <th className={thCls}>Statut</th>
              <th className={thCls}>Inscription</th>
              <th className={thCls}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const label = statusLabel[t.account_status];
              return (
                <tr key={t.id}>
                  <td className={tdCls}>
                    <span className="block font-medium">{t.full_name}</span>
                    <span className="block text-sm text-muted-foreground">{t.email}</span>
                  </td>
                  <td className={tdCls}>{t.subject ?? "—"}</td>
                  <td className={tdCls}>
                    <StatusBadge tone={statusTone(label)}>{label}</StatusBadge>
                  </td>
                  <td className={`${tdCls} text-sm text-muted-foreground`}>
                    {formatDateTimeFr(t.created_at)}
                  </td>
                  <td className={`${tdCls} text-right`}>
                    <div className="inline-flex flex-wrap justify-end gap-2">
                      {t.account_status !== "approved" ? (
                        <Button
                          size="sm"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ id: t.id, decision: "approved" })}
                        >
                          <Check /> Approuver
                        </Button>
                      ) : null}
                      {t.account_status === "pending" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ id: t.id, decision: "rejected" })}
                        >
                          <X /> Refuser
                        </Button>
                      ) : null}
                      {t.account_status === "approved" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ id: t.id, decision: "suspended" })}
                        >
                          Suspendre
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  Aucun compte enseignant dans cette catégorie.
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      )}
    </>
  );
}
