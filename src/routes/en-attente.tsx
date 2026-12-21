import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Clock, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AuthLayout, StatusBadge, statusTone } from "@/components/qa/kit";
import { useAuth } from "@/lib/auth/auth-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/en-attente")({
  head: () =>
    seo(
      "Statut du compte",
      "Votre compte enseignant est en attente de validation par un administrateur.",
    ),
  component: EnAttente,
});

const statusLabels: Record<string, string> = {
  pending: "En attente",
  approved: "Approuvé",
  rejected: "Refusé",
  suspended: "Suspendu",
};

function EnAttente() {
  const { profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);

  const status = profile?.account_status ?? "pending";
  const label = statusLabels[status] ?? "En attente";

  const handleRefresh = async () => {
    setChecking(true);
    const updated = await refreshProfile();
    setChecking(false);
    if (!updated) {
      void navigate({ to: "/connexion/$role", params: { role: "enseignant" } });
      return;
    }
    if (updated.role === "admin") {
      void navigate({ to: "/admin/enseignants" });
      return;
    }
    if (updated.role === "student") {
      void navigate({ to: "/eleve" });
      return;
    }
    if (updated.account_status === "approved") {
      toast.success("Votre compte enseignant a été approuvé !");
      void navigate({ to: "/enseignant" });
    } else {
      toast("Votre compte est toujours en attente de validation.");
    }
  };

  return (
    <AuthLayout label="Statut enseignant">
      <div className="mt-4 text-center">
        {status === "rejected" || status === "suspended" ? (
          <XCircle className="mx-auto size-11 text-danger-text" />
        ) : (
          <Clock className="mx-auto size-11 text-warning-text" />
        )}
        <h1 className="mt-3 text-[24px] leading-tight font-bold tracking-tight">
          {status === "rejected"
            ? "Demande refusée"
            : status === "suspended"
              ? "Compte suspendu"
              : "Compte en attente de validation"}
        </h1>
        <div className="mt-3 flex justify-center">
          <StatusBadge tone={statusTone(label)}>{label}</StatusBadge>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {profile ? `${profile.full_name} (${profile.email}). ` : ""}
          {status === "pending"
            ? "Un administrateur doit approuver votre compte enseignant avant que vous puissiez créer des quiz ou consulter les résultats."
            : "Contactez l’administrateur de votre établissement pour obtenir plus de détails."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => void handleRefresh()} disabled={checking}>
            <RefreshCw className={checking ? "animate-spin" : undefined} />
            Vérifier le statut
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void signOut().then(() => navigate({ to: "/" }));
            }}
          >
            Se déconnecter
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
