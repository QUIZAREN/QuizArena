import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Pencil, Plus, Save, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, StatusBadge, TextField } from "@/components/qa/kit";
import {
  addStudentToClass,
  assignTeacherClassSubject,
  createAdminClass,
  deleteClass,
  listAdminClasses,
  listApprovedTeachersForAdmin,
  listStudentsForAdmin,
  removeStudentFromClass,
  removeTeacherClassSubject,
  updateAdminClass,
} from "@/lib/api/classes";
import { listTeacherSubjects } from "@/lib/api/auth";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GRADE_LEVELS, SUBJECTS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/admin/classes")({
  head: () =>
    seo(
      "Classes et groupes (Admin)",
      "Créez et gérez les classes, assignez des enseignants et organisez les élèves.",
    ),
  component: AdminClassesPage,
});

function AdminClassesPage() {
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [gradeLevel, setGradeLevel] = useState<string>("1CP");
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [description, setDescription] = useState("");
  const [initialTeacherIds, setInitialTeacherIds] = useState<string[]>([]);

  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editGradeLevel, setEditGradeLevel] = useState<string>("1CP");
  const [editSubject, setEditSubject] = useState<string>(SUBJECTS[0]);
  const [editDescription, setEditDescription] = useState("");

  const [teacherQuery, setTeacherQuery] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [selectedSubjectByTeacher, setSelectedSubjectByTeacher] = useState<Record<string, string>>(
    {},
  );

  const classesQuery = useQuery({
    queryKey: ["admin", "classes"],
    queryFn: listAdminClasses,
  });

  const teachersQuery = useQuery({
    queryKey: ["admin", "approved-teachers"],
    queryFn: listApprovedTeachersForAdmin,
  });

  const teacherSubjectsQuery = useQuery({
    queryKey: ["admin", "teacher-subjects"],
    queryFn: () => listTeacherSubjects(),
  });

  const studentsQuery = useQuery({
    queryKey: ["admin", "students", studentQuery],
    queryFn: () => listStudentsForAdmin(studentQuery),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "classes"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "teacher-subjects"] });
    void queryClient.invalidateQueries({ queryKey: ["teacher", "classes"] });
    void queryClient.invalidateQueries({ queryKey: ["teacher", "class-subjects"] });
    void queryClient.invalidateQueries({ queryKey: ["teacher", "timetable"] });
  };

  const classes = classesQuery.data ?? [];
  const activeClass = classes.find((c) => c.id === selectedClassId) ?? classes[0] ?? null;

  useEffect(() => {
    if (!activeClass) {
      setEditing(false);
      return;
    }
    setEditName(activeClass.name);
    setEditGradeLevel(activeClass.grade_level ?? "1CP");
    setEditSubject(activeClass.subject ?? SUBJECTS[0]);
    setEditDescription(activeClass.description ?? "");
  }, [activeClass]);

  const createMutation = useMutation({
    mutationFn: () =>
      createAdminClass({
        name,
        gradeLevel,
        subject,
        description,
        teacherIds: initialTeacherIds,
      }),
    onSuccess: (cls) => {
      toast.success(`Groupe « ${cls.name} » créé`);
      setName("");
      setDescription("");
      setInitialTeacherIds([]);
      setSelectedClassId(cls.id);
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!activeClass) throw new Error("Aucune classe sélectionnée.");
      return updateAdminClass(activeClass.id, {
        name: editName,
        gradeLevel: editGradeLevel,
        subject: editSubject,
        description: editDescription,
      });
    },
    onSuccess: (cls) => {
      toast.success(`Groupe « ${cls.name} » mis à jour`);
      setEditing(false);
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteClass,
    onSuccess: () => {
      toast.success("Classe supprimée");
      setSelectedClassId(null);
      setEditing(false);
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const assignTeacherSubjectMutation = useMutation({
    mutationFn: ({
      classId,
      teacherId,
      subject: subj,
    }: {
      classId: string;
      teacherId: string;
      subject: string;
    }) => assignTeacherClassSubject(classId, teacherId, subj),
    onSuccess: () => {
      toast.success("Affectation enseignant / matière enregistrée");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const removeTeacherSubjectMutation = useMutation({
    mutationFn: removeTeacherClassSubject,
    onSuccess: () => {
      toast.success("Affectation retirée du groupe");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const addMemberMutation = useMutation({
    mutationFn: ({ classId, studentId }: { classId: string; studentId: string }) =>
      addStudentToClass(classId, studentId),
    onSuccess: () => {
      toast.success("Élève ajouté au groupe");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const removeMemberMutation = useMutation({
    mutationFn: removeStudentFromClass,
    onSuccess: () => {
      toast.success("Élève retiré du groupe");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const approvedTeachers = teachersQuery.data ?? [];
  const approvedSubjectsByTeacher = new Map<string, string[]>();
  for (const row of teacherSubjectsQuery.data ?? []) {
    if (row.status !== "approved") continue;
    const arr = approvedSubjectsByTeacher.get(row.teacher_id) ?? [];
    if (!arr.includes(row.subject)) arr.push(row.subject);
    approvedSubjectsByTeacher.set(row.teacher_id, arr);
  }
  const existingPairKeys = new Set(
    (activeClass?.subjectAssignments ?? []).map((a) => `${a.teacher_id}::${a.subject}`),
  );
  const candidateTeachers = approvedTeachers.filter((t) => {
    const q = teacherQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.full_name.toLowerCase().includes(q) ||
      t.email.toLowerCase().includes(q) ||
      (t.subject ?? "").toLowerCase().includes(q)
    );
  });

  const memberIds = new Set((activeClass?.members ?? []).map((m) => m.student_id));
  const candidateStudents = (studentsQuery.data ?? []).filter((s) => !memberIds.has(s.id));

  const toggleInitialTeacher = (id: string, checked: boolean) => {
    setInitialTeacherIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id),
    );
  };

  return (
    <>
      <PageHeader
        title="Classes et groupes"
        subtitle="Administration centralisée : créez les groupes, assignez un ou plusieurs enseignants et organisez les élèves."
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
                id="admin-class-name"
                label="Nom"
                required
                placeholder="Ex. : 5e B — Groupe 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <SelectField
                id="admin-class-grade"
                label="Niveau"
                value={gradeLevel}
                onValueChange={setGradeLevel}
                options={GRADE_LEVELS}
              />
              <SelectField
                id="admin-class-subject"
                label="Matière principale"
                value={subject}
                onValueChange={setSubject}
                options={SUBJECTS}
              />
              <div className="space-y-1.5">
                <Label htmlFor="admin-class-desc">Description (optionnel)</Label>
                <Textarea
                  id="admin-class-desc"
                  rows={2}
                  placeholder="Précisions sur ce groupe…"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              {approvedTeachers.length > 0 ? (
                <fieldset className="space-y-2 rounded-[9px] border p-3">
                  <legend className="px-1 text-xs font-semibold text-muted-foreground">
                    Enseignants assignés (optionnel)
                  </legend>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto">
                    {approvedTeachers.map((t) => (
                      <div key={t.id} className="flex items-center gap-2">
                        <Checkbox
                          id={`init-teacher-${t.id}`}
                          checked={initialTeacherIds.includes(t.id)}
                          onCheckedChange={(checked) =>
                            toggleInitialTeacher(t.id, checked === true)
                          }
                        />
                        <Label
                          htmlFor={`init-teacher-${t.id}`}
                          className="cursor-pointer text-sm font-normal"
                        >
                          {t.full_name}
                          {t.subject ? (
                            <span className="ml-1 text-xs text-muted-foreground">
                              ({t.subject})
                            </span>
                          ) : null}
                        </Label>
                      </div>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                {createMutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                Créer le groupe
              </Button>
            </form>
          </Panel>

          <Panel title={`Tous les groupes (${classes.length})`}>
            {classesQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Chargement…
              </div>
            ) : classes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun groupe créé pour le moment.</p>
            ) : (
              <ul className="space-y-2">
                {classes.map((c) => {
                  const selected = activeClass?.id === c.id;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClassId(c.id);
                          setEditing(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-[9px] border px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? "border-primary bg-primary-soft text-primary-text"
                            : "bg-card hover:bg-muted"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{c.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {c.grade_level ?? "—"} · {c.teachers.length} enseignant
                            {c.teachers.length > 1 ? "s" : ""} · {c.members.length} élève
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
          title={activeClass ? activeClass.name : "Sélectionnez un groupe"}
          action={
            activeClass ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setEditing((prev) => !prev)}>
                  <Pencil /> {editing ? "Annuler" : "Modifier"}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(activeClass.id)}
                >
                  <Trash2 /> Supprimer
                </Button>
              </div>
            ) : null
          }
        >
          {!activeClass ? (
            <p className="text-muted-foreground">
              Créez ou sélectionnez un groupe à gauche pour gérer ses enseignants et ses élèves.
            </p>
          ) : (
            <div className="space-y-6">
              {editing ? (
                <form
                  className="space-y-3 rounded-[9px] border bg-muted/30 p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editName.trim()) return;
                    updateMutation.mutate();
                  }}
                >
                  <h3 className="text-sm font-semibold">Modifier les informations du groupe</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <TextField
                        id="edit-class-name"
                        label="Nom"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                    </div>
                    <SelectField
                      id="edit-class-grade"
                      label="Niveau"
                      value={editGradeLevel}
                      onValueChange={setEditGradeLevel}
                      options={GRADE_LEVELS}
                    />
                    <SelectField
                      id="edit-class-subject"
                      label="Matière principale"
                      value={editSubject}
                      onValueChange={setEditSubject}
                      options={SUBJECTS}
                    />
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="edit-class-desc">Description</Label>
                      <Textarea
                        id="edit-class-desc"
                        rows={2}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(false)}
                    >
                      Annuler
                    </Button>
                    <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                      {updateMutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                      Enregistrer
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <StatusBadge tone="neutral">
                    {activeClass.grade_level ?? "Niveau libre"}
                  </StatusBadge>
                  {activeClass.subject ? (
                    <StatusBadge tone="primary">{activeClass.subject}</StatusBadge>
                  ) : null}
                  {activeClass.description ? (
                    <span className="ml-1">{activeClass.description}</span>
                  ) : null}
                </div>
              )}

              {/* Teacher <-> Subject <-> Class assignments section */}
              <div className="space-y-3 border-t pt-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Users className="size-4" /> Enseignants &amp; matières assignés (
                    {activeClass.subjectAssignments.length})
                  </h3>
                </div>
                {activeClass.subjectAssignments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucune affectation enseignant / matière pour ce groupe. Assignez un enseignant
                    et une matière ci-dessous.
                  </p>
                ) : (
                  <ul className="divide-y rounded-[9px] border">
                    {activeClass.subjectAssignments.map((a) => (
                      <li
                        key={a.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-1.5 truncate font-medium">
                            <span>{a.teacher_name}</span>
                            <StatusBadge tone="primary">{a.subject}</StatusBadge>
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {a.teacher_email}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={removeTeacherSubjectMutation.isPending}
                          onClick={() => removeTeacherSubjectMutation.mutate(a.id)}
                        >
                          <UserMinus className="size-4" /> Retirer
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                <div>
                  <Input
                    placeholder="Rechercher un enseignant approuvé à assigner…"
                    value={teacherQuery}
                    onChange={(e) => setTeacherQuery(e.target.value)}
                  />
                  <ul className="mt-2 max-h-56 divide-y overflow-y-auto rounded-[9px] border">
                    {candidateTeachers.map((t) => {
                      const tSubjects = approvedSubjectsByTeacher.get(t.id) ?? [];
                      const subjectPool = tSubjects.length > 0 ? tSubjects : [...SUBJECTS];
                      const availableForClass = subjectPool.filter(
                        (s) => !existingPairKeys.has(`${t.id}::${s}`),
                      );
                      const chosenSubject =
                        selectedSubjectByTeacher[t.id] &&
                        availableForClass.includes(selectedSubjectByTeacher[t.id]!)
                          ? selectedSubjectByTeacher[t.id]!
                          : (availableForClass[0] ?? "");
                      return (
                        <li
                          key={t.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{t.full_name}</p>
                            <p className="truncate text-xs text-muted-foreground">{t.email}</p>
                          </div>
                          {availableForClass.length > 0 ? (
                            <div className="flex items-center gap-2">
                              <Select
                                value={chosenSubject}
                                onValueChange={(val) =>
                                  setSelectedSubjectByTeacher((prev) => ({
                                    ...prev,
                                    [t.id]: val,
                                  }))
                                }
                              >
                                <SelectTrigger className="h-8 w-44 text-xs">
                                  <SelectValue placeholder="Matière" />
                                </SelectTrigger>
                                <SelectContent>
                                  {availableForClass.map((s) => (
                                    <SelectItem key={s} value={s}>
                                      {s}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!chosenSubject || assignTeacherSubjectMutation.isPending}
                                onClick={() =>
                                  chosenSubject &&
                                  assignTeacherSubjectMutation.mutate({
                                    classId: activeClass.id,
                                    teacherId: t.id,
                                    subject: chosenSubject,
                                  })
                                }
                              >
                                <UserPlus /> Assigner
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Déjà assigné sur ses matières
                            </span>
                          )}
                        </li>
                      );
                    })}
                    {candidateTeachers.length === 0 ? (
                      <li className="px-4 py-4 text-center text-sm text-muted-foreground">
                        Aucun autre enseignant approuvé disponible.
                      </li>
                    ) : null}
                  </ul>
                </div>
              </div>

              {/* Student membership section */}
              <div className="space-y-3 border-t pt-5">
                <h3 className="text-sm font-semibold">
                  Élèves du groupe ({activeClass.members.length})
                </h3>
                {activeClass.members.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucun élève inscrit dans ce groupe.
                  </p>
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
                          disabled={removeMemberMutation.isPending}
                          onClick={() => removeMemberMutation.mutate(m.membership_id)}
                        >
                          Retirer
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                <div>
                  <h4 className="mb-2 text-sm font-medium">Ajouter un élève existant</h4>
                  <Input
                    placeholder="Rechercher un élève par nom, e-mail ou niveau…"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                  />
                  <ul className="mt-2 max-h-56 divide-y overflow-y-auto rounded-[9px] border">
                    {candidateStudents.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2">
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
                      <li className="px-4 py-4 text-center text-sm text-muted-foreground">
                        Aucun autre élève disponible.
                      </li>
                    ) : null}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
