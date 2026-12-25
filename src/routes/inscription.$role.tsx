import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AuthLayout, SelectField, TextField } from "@/components/qa/kit";
import { signUpWithEmail } from "@/lib/api/auth";
import { useAuth } from "@/lib/auth/auth-context";
import { SupabaseConfigNotice } from "@/lib/auth/route-guard";
import { SUBJECTS } from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/inscription/$role")({
  beforeLoad: ({ params }) => {
    if (params.role !== "enseignant" && params.role !== "eleve") throw notFound();
  },
  head: () => seo("Create account", "Create your teacher or student account on QuizArena."),
  component: Inscription,
});

function Inscription() {
  const { role } = Route.useParams();
  const navigate = useNavigate();
  const { configured, refreshProfile } = useAuth();
  const { dict, format, formatError } = useI18n();
  const teacher = role === "enseignant";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [choice, setChoice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  if (!configured) return <SupabaseConfigNotice />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError(dict.auth.passwordMismatch);
      return;
    }
    if (teacher && !choice) {
      setError(dict.auth.chooseSubject);
      return;
    }

    setSubmitting(true);
    try {
      const data = await signUpWithEmail({
        email,
        password,
        fullName,
        role: teacher ? "teacher" : "student",
        ...(teacher ? { subject: choice } : {}),
      });

      if (!data.session) {
        setConfirmationSent(true);
        toast.success(dict.auth.accountCreatedConfirm);
        return;
      }

      await refreshProfile();
      if (teacher) {
        toast.success(dict.auth.accountCreatedPending);
        void navigate({ to: "/en-attente" });
      } else {
        toast.success(dict.auth.welcomeToast);
        void navigate({ to: "/eleve" });
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmationSent) {
    return (
      <AuthLayout label={teacher ? dict.roles.teacherSpace : dict.roles.studentSpace}>
        <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">
          {dict.auth.checkEmailTitle}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {format(dict.auth.checkEmailBody, { email })}
          {teacher ? dict.auth.checkEmailTeacherNote : dict.auth.checkEmailStudentNote}
        </p>
        <Button asChild className="mt-6 w-full">
          <Link to="/connexion/$role" params={{ role }}>
            {dict.auth.goToSignIn}
          </Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout label={teacher ? dict.roles.teacherSpace : dict.roles.studentSpace}>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">
        {dict.auth.signUpTitle}
      </h1>
      <p className="mt-1 text-muted-foreground">
        {teacher ? dict.auth.signUpTeacherSubtitle : dict.auth.signUpStudentSubtitle}
      </p>
      <form className="mt-6 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <TextField
          id="name"
          label={dict.auth.fullNameLabel}
          required
          autoComplete="name"
          placeholder={teacher ? "Marie Dupont" : "Sarah Martin"}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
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
        {teacher ? (
          <SelectField
            id="subject"
            label={dict.auth.subjectLabel}
            value={choice}
            onValueChange={setChoice}
            options={SUBJECTS}
            placeholder={dict.auth.subjectPlaceholder}
          />
        ) : null}
        <TextField
          id="password"
          label={dict.auth.passwordLabel}
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TextField
          id="confirm"
          label={dict.auth.confirmPasswordLabel}
          type="password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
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
          {dict.auth.createMyAccount}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        {dict.auth.alreadyRegistered}{" "}
        <Link
          to="/connexion/$role"
          params={{ role }}
          className="font-medium text-primary-text hover:underline"
        >
          {dict.landing.signIn}
        </Link>
      </p>
    </AuthLayout>
  );
}
