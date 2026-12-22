import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, ShieldAlert, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/qa/kit";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n } from "@/lib/i18n/i18n-context";
import type { UserRole } from "@/lib/supabase/database.types";

export function SupabaseConfigNotice() {
  const { dict } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <Panel className="max-w-[540px]">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning-text">
            <Wrench className="size-5" strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">{dict.auth.configTitle}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{dict.auth.configDesc}</p>
            <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>{dict.auth.configStep1}</li>
              <li>{dict.auth.configStep2}</li>
              <li>{dict.auth.configStep3}</li>
            </ol>
            <div className="mt-5">
              <Button asChild variant="outline">
                <Link to="/">← {dict.common.backHome}</Link>
              </Button>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export function RequireRole({
  allowedRoles,
  loginRole,
  requireApproved = true,
  children,
}: {
  allowedRoles: readonly UserRole[];
  loginRole: "enseignant" | "eleve" | "admin";
  requireApproved?: boolean;
  children: ReactNode;
}) {
  const { configured, loading, session, profile, signOut } = useAuth();
  const { dict, format } = useI18n();

  if (!configured) return <SupabaseConfigNotice />;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
          <span>{dict.auth.checkingSession}</span>
        </div>
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[440px] text-center">
          <ShieldAlert className="mx-auto size-10 text-primary-text" strokeWidth={1.75} />
          <h1 className="mt-3 text-xl font-bold tracking-tight">{dict.auth.loginRequiredTitle}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{dict.auth.loginRequiredDesc}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/connexion/$role" params={{ role: loginRole }}>
                {dict.landing.signIn}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/">{dict.nav.student.home}</Link>
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!allowedRoles.includes(profile.role)) {
    const homeTo =
      profile.role === "admin"
        ? "/admin/enseignants"
        : profile.role === "teacher"
          ? profile.account_status === "approved"
            ? "/enseignant"
            : "/en-attente"
          : "/eleve";
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[460px] text-center">
          <ShieldAlert className="mx-auto size-10 text-danger-text" strokeWidth={1.75} />
          <h1 className="mt-3 text-xl font-bold tracking-tight">{dict.auth.accessDeniedTitle}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {format(dict.auth.accessDeniedDesc, { email: profile.email })}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to={homeTo}>{dict.auth.goToSpace}</Link>
            </Button>
            <Button variant="outline" onClick={() => void signOut()}>
              {dict.common.signOut}
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (requireApproved && profile.account_status !== "approved") {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[480px] text-center">
          <ShieldAlert className="mx-auto size-10 text-warning-text" strokeWidth={1.75} />
          <h1 className="mt-3 text-xl font-bold tracking-tight">
            {profile.account_status === "pending"
              ? dict.auth.pendingTitle
              : profile.account_status === "rejected"
                ? dict.auth.rejectedTitle
                : dict.auth.suspendedTitle}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {profile.account_status === "pending"
              ? dict.auth.pendingDesc
              : dict.auth.contactAdminDesc}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/en-attente">{dict.auth.viewStatus}</Link>
            </Button>
            <Button variant="outline" onClick={() => void signOut()}>
              {dict.common.signOut}
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  return <>{children}</>;
}
