import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout, TextField } from "@/components/qa/kit";
import { getCurrentProfile, requestPasswordReset, signInWithEmail } from "@/lib/api/auth";
import { useAuth } from "@/lib/auth/auth-context";
import { SupabaseConfigNotice } from "@/lib/auth/route-guard";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/connexion/$role")({
  beforeLoad: ({ params }) => {
    if (params.role !== "enseignant" && params.role !== "eleve" && params.role !== "admin") {
      throw notFound();
    }
  },
  head: () => seo("Sign in", "Sign in to your teacher, student, or administrator portal."),
  component: Connexion,
});

function Connexion() {
  const { role } = Route.useParams();
  const navigate = useNavigate();
  const { configured, refreshProfile } = useAuth();
  const { locale, dict, formatError } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!configured) return <SupabaseConfigNotice />;

  const label =
    role === "admin"
      ? dict.roles.adminSpace
      : role === "enseignant"
        ? dict.roles.teacherSpace
        : dict.roles.studentSpace;

  const subtitle =
    role === "admin"
      ? dict.auth.signInAdminSubtitle
      : role === "enseignant"
        ? dict.auth.signInTeacherSubtitle
        : dict.auth.signInStudentSubtitle;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const authData = await signInWithEmail(email, password);
      const userId = authData.user?.id;
      if (!userId) throw new Error(dict.auth.sessionMissing);

      const profile = await getCurrentProfile(userId);
      await refreshProfile();

      if (!profile) {
        setError(dict.auth.profileMissing);
        return;
      }

      if (profile.role === "admin") {
        void navigate({ to: "/admin/enseignants" });
        return;
      }
      if (profile.role === "teacher") {
        if (profile.account_status !== "approved") {
          void navigate({ to: "/en-attente" });
          return;
        }
        void navigate({ to: "/enseignant" });
        return;
      }
      void navigate({ to: "/eleve" });
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      toast.error(dict.auth.enterEmailFirst);
      return;
    }
    try {
      await requestPasswordReset(email);
      toast.success(dict.auth.resetSent);
    } catch (err) {
      toast.error(formatError(err));
    }
  };

  return (
    <AuthLayout label={label}>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">
        {dict.auth.signInTitle}
      </h1>
      <p className="mt-1 text-muted-foreground">{subtitle}</p>
      <form className="mt-6 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <TextField
          id="email"
          label={dict.auth.emailLabel}
          type="email"
          required
          autoComplete="email"
          placeholder={dict.auth.emailPlaceholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div className="space-y-1.5">
          <Label htmlFor="password">{dict.auth.passwordLabel}</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              className="pr-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-label={
                showPassword
                  ? locale === "en"
                    ? "Hide password"
                    : "Masquer le mot de passe"
                  : locale === "en"
                    ? "Show password"
                    : "Afficher le mot de passe"
              }
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <div className="text-right">
          <button
            type="button"
            className="cursor-pointer text-sm font-medium text-primary-text hover:underline"
            onClick={() => void handleReset()}
          >
            {dict.auth.forgotPassword}
          </button>
        </div>
        {error ? (
          <p
            role="alert"
            className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger-text"
          >
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? <Loader2 className="animate-spin" /> : null}
          {dict.landing.signIn}
        </Button>
      </form>
      {role !== "admin" ? (
        <p className="mt-5 text-center text-sm text-muted-foreground">
          {dict.auth.noAccount}{" "}
          <Link
            to="/inscription/$role"
            params={{ role }}
            className="font-medium text-primary-text hover:underline"
          >
            {dict.landing.createAccount}
          </Link>
        </p>
      ) : null}
    </AuthLayout>
  );
}
