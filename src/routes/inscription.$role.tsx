import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Loader2, Lock, Mail, User } from "lucide-react";
import { toast } from "sonner";

import { ArenaAuthLayout, ArenaField, primaryBtn } from "@/components/qa/arena";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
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
    if (teacher && selectedSubjects.length === 0) {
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
        ...(teacher ? { subjects: selectedSubjects } : {}),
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
      <ArenaAuthLayout label={teacher ? dict.roles.teacherSpace : dict.roles.studentSpace}>
        <h1 className="text-[24px] leading-tight font-bold tracking-tight">
          {dict.auth.checkEmailTitle}
        </h1>
        <p className="mt-2 text-[#5d667d] dark:text-[#9aa3b8]">
          {format(dict.auth.checkEmailBody, { email })}
          {teacher ? dict.auth.checkEmailTeacherNote : dict.auth.checkEmailStudentNote}
        </p>
        <Link to="/connexion/$role" params={{ role }} className={`${primaryBtn} mt-6 w-full`}>
          {dict.auth.goToSignIn}
        </Link>
      </ArenaAuthLayout>
    );
  }

  return (
    <ArenaAuthLayout label={teacher ? dict.roles.teacherSpace : dict.roles.studentSpace}>
      <h1 className="text-center text-[24px] font-bold tracking-tight">{dict.auth.signUpTitle}</h1>
      <p className="mt-1 text-center text-sm text-[#5d667d] dark:text-[#9aa3b8]">
        {teacher ? dict.auth.signUpTeacherSubtitle : dict.auth.signUpStudentSubtitle}
      </p>

      <form className="mt-5 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <ArenaField
          id="name"
          icon={User}
          label={dict.auth.fullNameLabel}
          required
          autoComplete="name"
          placeholder={teacher ? "Marie Dupont" : "Sarah Martin"}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <ArenaField
          id="email"
          icon={Mail}
          label={dict.auth.emailLabel}
          type="email"
          required
          autoComplete="email"
          placeholder={dict.auth.emailPlaceholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {teacher ? (
          <fieldset className="space-y-2 rounded-[10px] border border-[#dfe2ee] dark:border-[#2c354e] p-3">
            <legend className="px-1 text-sm font-medium">{dict.auth.subjectLabel}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SUBJECTS.map((subj) => {
                const checked = selectedSubjects.includes(subj);
                return (
                  <label
                    key={subj}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) =>
                        setSelectedSubjects((prev) =>
                          next === true
                            ? prev.includes(subj)
                              ? prev
                              : [...prev, subj]
                            : prev.filter((item) => item !== subj),
                        )
                      }
                    />
                    <Label className="cursor-pointer font-normal">{subj}</Label>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}
        <ArenaField
          id="password"
          icon={Lock}
          label={dict.auth.passwordLabel}
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <ArenaField
          id="confirm"
          icon={Lock}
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
            className="rounded-[8px] bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        ) : null}
        <button type="submit" className={`${primaryBtn} w-full`} disabled={submitting}>
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
          {dict.auth.createMyAccount}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-[#5d667d] dark:text-[#9aa3b8]">
        {dict.auth.alreadyRegistered}{" "}
        <Link
          to="/connexion/$role"
          params={{ role }}
          className="font-medium text-[#7c1fe8] hover:underline dark:text-[#b277ff]"
        >
          {dict.landing.signIn}
        </Link>
      </p>
    </ArenaAuthLayout>
  );
}
