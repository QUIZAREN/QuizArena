import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Panel, SelectField, TextField } from "@/components/qa/kit";
import {
  addStudentToClass,
  createClass,
  deleteClass,
  listTeacherClasses,
  removeStudentFromClass,
  searchStudentsForTeacher,
} from "@/lib/api/classes";
import { useAuth } from "@/lib/auth/auth-context";
import { GRADE_LEVELS, SUBJECTS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/classes")({
  head: () => seo("Classes et groupes", "Créez vos classes et gérez les élèves inscrits."),
  component: ClassesPage,
});

function ClassesPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [gradeLevel, setGradeLevel] = useState<string>("5e");
  const [subject, setSubject] = useState<string>(profile?.subject ?? SUBJECTS[0]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [studentQuery, setStudentQuery] = useState("");

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const searchQuery = useQuery({
    queryKey: ["teacher", "students", studentQuery],
    queryFn: () => searchStudentsForTeacher(studentQuery),
    enabled: Boolean(profile?.id),
  });

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["teacher", "classes", profile?.id] });

  const createMutation = useMutation({
    mutationFn: () =>
      createClass({
        teacherId: profile!.id,
        name,
        gradeLevel,
        subject,
      }),
    onSuccess: (cls) => {
      toast.success(`Classe « ${cls.name} » créée`);
      setName("");
      setSelectedClassId(cls.id);
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteClass,
    onSuccess: () => {
      toast.success("Classe supprimée");
      setSelectedClassId(null);
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const addMemberMutation = useMutation({
    mutationFn: ({ classId, studentId }: { classId: string; studentId: string }) =>
      addStudentToClass(classId, studentId),
    onSuccess: () => {
      toast.success("Élève ajouté à la classe");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const removeMemberMutation = useMutation({
    mutationFn: removeStudentFromClass,
    onSuccess: () => {
      toast.success("Élève retiré de la classe");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const classes = classesQuery.data ?? [];
  const activeClass = classes.find((c) => c.id === selectedClassId) ?? classes[0] ?? null;
  const memberIds = new Set((activeClass?.members ?? []).map((m) => m.student_id));
  const candidateStudents = (searchQuery.data ?? []).filter((s) => !memberIds.has(s.id));

  return (
    <>
      <PageHeader
        title="Classes et groupes"
        subtitle="Les destinataires sélectionnés pour vos devoirs et tests proviennent de ces groupes."
      />

      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Créer une classe ou un groupe">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                createMutation.mutate();
              }}
            >
              <TextField
                id="class-name"
                label="Nom"
                required
                placeholder="Ex. : 5e B — Groupe 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <SelectField
                id="class-grade"
                label="Niveau"
                value={gradeLevel}
                onValueChange={setGradeLevel}
                options={GRADE_LEVELS}
              />
              <SelectField
                id="class-subject"
                label="Matière"
                value={subject}
                onValueChange={setSubject}
                options={SUBJECTS}
              />
              <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                <Plus /> Créer
              </Button>
            </form>
          </Panel>

          <Panel title={`Mes classes (${classes.length})`}>
            {classesQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Chargement…
              </div>
            ) : classes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune classe créée.</p>
            ) : (
              <ul className="space-y-2">
                {classes.map((c) => {
                  const selected = activeClass?.id === c.id;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedClassId(c.id)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-[9px] border px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? "border-primary bg-primary-soft text-primary-text"
                            : "bg-card hover:bg-muted"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{c.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {c.grade_level ?? "—"} · {c.members.length} élève
                            {c.members.length > 1 ? "s" : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <Panel
          title={activeClass ? activeClass.name : "Sélectionnez une classe"}
          action={
            activeClass ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => deleteMutation.mutate(activeClass.id)}
              >
                <Trash2 /> Supprimer
              </Button>
            ) : null
          }
        >
          {!activeClass ? (
            <p className="text-muted-foreground">
              Créez ou sélectionnez une classe à gauche pour gérer ses élèves.
            </p>
          ) : (
            <div className="space-y-6">
              <div>
                <h3 className="mb-2 text-sm font-semibold">
                  Élèves inscrits ({activeClass.members.length})
                </h3>
                {activeClass.members.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucun élève dans cette classe.</p>
                ) : (
                  <ul className="divide-y rounded-[9px] border">
                    {activeClass.members.map((m) => (
                      <li
                        key={m.membership_id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{m.full_name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {m.email} · {m.grade_level ?? "—"}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeMemberMutation.mutate(m.membership_id)}
                        >
                          Retirer
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">Ajouter un élève existant</h3>
                <Input
                  placeholder="Rechercher par nom, e-mail ou niveau…"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                />
                <ul className="mt-3 max-h-64 divide-y overflow-y-auto rounded-[9px] border">
                  {candidateStudents.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{s.full_name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {s.email} · {s.grade_level ?? "—"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={addMemberMutation.isPending}
                        onClick={() =>
                          addMemberMutation.mutate({
                            classId: activeClass.id,
                            studentId: s.id,
                          })
                        }
                      >
                        <UserPlus /> Ajouter
                      </Button>
                    </li>
                  ))}
                  {candidateStudents.length === 0 ? (
                    <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                      Aucun autre élève disponible.
                    </li>
                  ) : null}
                </ul>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
