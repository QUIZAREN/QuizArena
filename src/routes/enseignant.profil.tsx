import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  KeyRound,
  Library,
  ListChecks,
  Loader2,
  Mail,
  Save,
  ShieldCheck,
  UserCircle,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Panel, StatusBadge, TextField } from "@/components/qa/kit";
import { TeacherHero, TeacherStatCard } from "@/components/qa/teacher-fx";
import { listTeacherSubjects, requestPasswordReset, updateOwnProfile } from "@/lib/api/auth";
import { listTeacherClassSubjectAssignments } from "@/lib/api/classes";
import { listTeacherQuestions } from "@/lib/api/questions";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import type { AccountStatus } from "@/lib/supabase/database.types";

const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  pending: "En attente",
  approved: "Approuvé",
  rejected: "Refusé",
  suspended: "Suspendu",
};

export const Route = createFileRoute("/enseignant/profil")({
  head: () =>
    seo(
      "Mon profil enseignant",
      "Consultez et modifiez vos informations personnelles et votre sécurité.",
    ),
  component: ProfilEnseignant,
});

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "EN";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function ProfilEnseignant() {
  const { profile, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name);
  }, [profile]);

  const subjectsQuery = useQuery({
    queryKey: ["teacher", "subjects", profile?.id],
    queryFn: () => listTeacherSubjects(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const classSubjectsQuery = useQuery({
    queryKey: ["teacher", "class-subjects", profile?.id],
    queryFn: () => listTeacherClassSubjectAssignments(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const questionsQuery = useQuery({
    queryKey: ["teacher", "questions", profile?.id],
    queryFn: () => listTeacherQuestions(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error("Session introuvable.");
      if (!fullName.trim()) throw new Error("Le nom complet est obligatoire.");
      return updateOwnProfile(profile.id, {
        full_name: fullName.trim(),
      });
    },
    onSuccess: async () => {
      await refreshProfile();
      toast.success("Profil mis à jour !");
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.email) throw new Error("Adresse e-mail introuvable.");
      await requestPasswordReset(profile.email);
    },
    onSuccess: () => {
      setResetSent(true);
      toast.success("Un e-mail de réinitialisation de mot de passe a été envoyé.");
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const quizzes = quizzesQuery.data ?? [];
  const publishedCount = quizzes.filter((q) => q.status === "published").length;
  const questionCount = (questionsQuery.data ?? []).length;

  const statusLabel = profile ? ACCOUNT_STATUS_LABELS[profile.account_status] : "—";
  const createdDate = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : "—";

  const hasChanges = Boolean(profile) && fullName.trim() !== (profile?.full_name ?? "");
  const validatedSubjects = (subjectsQuery.data ?? []).filter((s) => s.status === "approved");
  const classSubjectAssignments = classSubjectsQuery.data ?? [];

  return (
    <>
      <TeacherHero
        icon={UserCircle}
        accent="violet"
        eyebrow="Compte enseignant"
        title={profile?.full_name ?? "Mon profil"}
        subtitle={
          profile
            ? `${profile.subject ?? "Matière non renseignée"} · ${profile.email}`
            : "Gérez vos informations personnelles."
        }
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
            <ShieldCheck className="size-3.5" />
            {statusLabel}
          </span>
        }
      />

      <div className="qa-stagger mb-6 grid gap-4 sm:grid-cols-3">
        <TeacherStatCard
          label="Quiz créés"
          value={String(quizzes.length)}
          hint="Total dans votre espace"
          icon={ListChecks}
          accent="indigo"
        />
        <TeacherStatCard
          label="Quiz publiés"
          value={String(publishedCount)}
          hint="Ouverts aux élèves"
          icon={CheckCircle2}
          accent="emerald"
        />
        <TeacherStatCard
          label="Questions en banque"
          value={String(questionCount)}
          hint="Prêtes à réutiliser"
          icon={Library}
          accent="amber"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Informations personnelles" className="border-t-4 border-t-violet-500">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <div className="flex items-center gap-4 rounded-[14px] border bg-muted/30 p-4">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-xl font-bold text-white shadow-md">
                {getInitials(fullName || profile?.full_name || "EN")}
              </div>
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">{profile?.full_name ?? "Enseignant"}</p>
                <p className="truncate text-sm text-muted-foreground">{profile?.email}</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <StatusBadge tone="primary">Enseignant</StatusBadge>
                  <StatusBadge
                    tone={profile?.account_status === "approved" ? "success" : "warning"}
                  >
                    {statusLabel}
                  </StatusBadge>
                </div>
              </div>
            </div>

            <TextField
              id="profile-fullname"
              label="Nom complet"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex. : Marie Dupont"
            />

            <div className="space-y-1.5">
              <TextField
                id="profile-email"
                label="Adresse e-mail"
                type="email"
                disabled
                value={profile?.email ?? ""}
                readOnly
              />
              <p className="text-xs text-muted-foreground">
                L’adresse e-mail de connexion ne peut pas être modifiée directement depuis cette
                page.
              </p>
            </div>

            <div className="flex justify-end border-t pt-4">
              <Button
                type="submit"
                disabled={saveMutation.isPending || !hasChanges}
                className="bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-700 hover:to-indigo-700"
              >
                {saveMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                Enregistrer les modifications
              </Button>
            </div>
          </form>
        </Panel>

        <div className="space-y-5">
          <Panel title="Détails du compte" className="border-t-4 border-t-indigo-500">
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2.5">
                <Mail className="mt-0.5 size-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">E-mail</p>
                  <p className="truncate font-medium">{profile?.email ?? "—"}</p>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <BookOpen className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="text-xs text-muted-foreground">Matières validées</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {validatedSubjects.length > 0 ? (
                      validatedSubjects.map((s) => (
                        <StatusBadge key={s.id} tone="success">
                          {s.subject}
                        </StatusBadge>
                      ))
                    ) : (
                      <p className="font-medium">{profile?.subject ?? "Aucune matière validée"}</p>
                    )}
                  </div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <Users className="mt-0.5 size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    Affectations groupes &amp; matières (gérées par l’admin)
                  </p>
                  {classSubjectAssignments.length > 0 ? (
                    <ul className="mt-1 space-y-1">
                      {classSubjectAssignments.map((a) => (
                        <li key={a.id} className="text-xs font-medium">
                          {a.class_name} · <span className="text-primary-text">{a.subject}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">Aucune affectation de groupe</p>
                  )}
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="text-xs text-muted-foreground">Membre depuis</p>
                  <p className="font-medium">{createdDate}</p>
                </div>
              </li>
            </ul>
          </Panel>

          <Panel title="Sécurité" className="border-t-4 border-t-rose-500">
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Recevez un lien sécurisé par e-mail pour modifier votre mot de passe.
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={resetMutation.isPending || !profile?.email}
                onClick={() => resetMutation.mutate()}
              >
                {resetMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <KeyRound className="size-4" />
                )}
                Réinitialiser mon mot de passe
              </Button>
              {resetSent ? (
                <p className="rounded-[9px] bg-success-soft px-3 py-2 text-xs text-success-text">
                  Lien envoyé à <strong>{profile?.email}</strong>. Vérifiez votre boîte de
                  réception.
                </p>
              ) : null}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
