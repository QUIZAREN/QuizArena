import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Clock, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AuthLayout, StatusBadge, statusTone } from "@/components/qa/kit";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/en-attente")({
  head: () =>
    seo("Account Status", "Your teacher account is awaiting approval by an administrator."),
  component: EnAttente,
});

function EnAttente() {
  const { profile, refreshProfile, signOut } = useAuth();
  const { dict, formatStatus } = useI18n();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);

  const status = profile?.account_status ?? "pending";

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
      toast.success(dict.auth.statusApprovedToast);
      void navigate({ to: "/enseignant" });
    } else {
      toast(dict.auth.statusStillPending);
    }
  };

  return (
    <AuthLayout label={dict.roles.teacherStatus}>
      <div className="mt-4 text-center">
        {status === "rejected" || status === "suspended" ? (
          <XCircle className="mx-auto size-11 text-danger-text" strokeWidth={1.75} />
        ) : (
          <Clock className="mx-auto size-11 text-primary-text" strokeWidth={1.75} />
        )}
        <h1 className="mt-3 text-[24px] leading-tight font-bold tracking-tight">
          {status === "rejected"
            ? dict.auth.rejectedTitle
            : status === "suspended"
              ? dict.auth.suspendedTitle
              : dict.auth.pendingTitle}
        </h1>
        <div className="mt-3 flex justify-center">
          <StatusBadge tone={statusTone(status)}>{formatStatus(status)}</StatusBadge>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {profile ? `${profile.full_name} (${profile.email}). ` : ""}
          {status === "pending" ? dict.auth.pendingPageDesc : dict.auth.contactAdminDesc}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => void handleRefresh()} disabled={checking}>
            <RefreshCw className={checking ? "animate-spin" : undefined} strokeWidth={1.75} />
            {dict.auth.checkStatusBtn}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void signOut().then(() => navigate({ to: "/" }));
            }}
          >
            {dict.common.signOut}
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
