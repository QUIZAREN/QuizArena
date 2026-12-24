import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Panel, SelectField } from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { listTeacherResults } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import {
  ASSESSMENT_TYPE_LABELS,
  ATTEMPT_STATUS_LABELS,
  formatDateTimeFr,
  formatDurationSeconds,
  percentToOutOfTwenty,
} from "@/lib/domain/assessment";
import { deliverFile, toCsv } from "@/lib/download";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/export")({
  head: () =>
    seo("Export des résultats", "Téléchargez les résultats réels d’un quiz au format CSV."),
  component: ExportCsv,
});

const columns = [
  { key: "student_name", label: "Élève" },
  { key: "quiz_title", label: "Quiz" },
  { key: "assessment_type", label: "Type" },
  { key: "status", label: "Statut" },
  { key: "score_percent", label: "Score (%)" },
  { key: "note_20", label: "Note (/20)" },
  { key: "earned_points", label: "Points gagnés" },
  { key: "correct_count", label: "Correctes" },
  { key: "incorrect_count", label: "Incorrectes" },
  { key: "unanswered_count", label: "Sans réponse" },
  { key: "duration_elapsed_seconds", label: "Durée" },
  { key: "submitted_at", label: "Date" },
  { key: "smartguard_count", label: "Incidents SmartGuard" },
] as const;

type ColumnKey = (typeof columns)[number]["key"];

function ExportCsv() {
  const { profile } = useAuth();
  const [quizTitle, setQuizTitle] = useState("Tous les quiz");
  const [picked, setPicked] = useState<ColumnKey[]>([
    "student_name",
    "quiz_title",
    "status",
    "score_percent",
    "note_20",
    "earned_points",
    "duration_elapsed_seconds",
  ]);

  const resultsQuery = useQuery({
    queryKey: ["teacher", "results", profile?.id],
    queryFn: () => listTeacherResults(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const all = resultsQuery.data ?? [];
  const quizOptions = ["Tous les quiz", ...Array.from(new Set(all.map((r) => r.quiz_title)))];
  const rows = all.filter((r) => quizTitle === "Tous les quiz" || r.quiz_title === quizTitle);
  const active = columns.filter((c) => picked.includes(c.key));

  const formatCell = (r: (typeof all)[number], key: ColumnKey): string => {
    switch (key) {
      case "student_name":
        return r.student_name;
      case "quiz_title":
        return r.quiz_title;
      case "assessment_type":
        return ASSESSMENT_TYPE_LABELS[r.assessment_type];
      case "status":
        return ATTEMPT_STATUS_LABELS[r.status];
      case "score_percent":
        return r.score_percent !== null ? `${r.score_percent} %` : "";
      case "note_20":
        return r.score_percent !== null ? String(percentToOutOfTwenty(r.score_percent)) : "";
      case "earned_points":
        return r.earned_points !== null ? `${r.earned_points} / ${r.total_points ?? 0}` : "";
      case "correct_count":
        return r.correct_count !== null ? String(r.correct_count) : "";
      case "incorrect_count":
        return r.incorrect_count !== null ? String(r.incorrect_count) : "";
      case "unanswered_count":
        return r.unanswered_count !== null ? String(r.unanswered_count) : "";
      case "duration_elapsed_seconds":
        return formatDurationSeconds(r.duration_elapsed_seconds);
      case "submitted_at":
        return formatDateTimeFr(r.submitted_at ?? r.expired_at);
      case "smartguard_count":
        return String(r.smartguard_count);
    }
  };

  const download = () => {
    const lines = [
      active.map((c) => c.label),
      ...rows.map((r) => active.map((c) => formatCell(r, c.key))),
    ];
    void deliverFile(
      new Blob([toCsv(lines)], { type: "text/csv;charset=utf-8" }),
      "resultats-quizarena.csv",
    );
  };

  return (
    <>
      <TeacherHero
        icon={FileSpreadsheet}
        accent="emerald"
        eyebrow="Exports & tableurs"
        title="Export des résultats"
        subtitle="Exportez les résultats réels pour votre tableur ou votre logiciel de notes."
      />
      {resultsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement des données…
        </div>
      ) : (
        <Panel className="max-w-[640px]">
          <div className="space-y-5">
            <SelectField
              id="quiz"
              label="Quiz"
              value={quizTitle}
              onValueChange={setQuizTitle}
              options={quizOptions}
            />
            <fieldset>
              <legend className="text-sm font-medium">Colonnes à inclure</legend>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {columns.map((c) => (
                  <div key={c.key} className="flex items-center gap-2.5">
                    <Checkbox
                      id={`col-${c.key}`}
                      checked={picked.includes(c.key)}
                      onCheckedChange={(v) =>
                        setPicked((prev) =>
                          v === true ? [...prev, c.key] : prev.filter((k) => k !== c.key),
                        )
                      }
                    />
                    <label htmlFor={`col-${c.key}`} className="cursor-pointer text-sm">
                      {c.label}
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>
            <p className="text-sm text-muted-foreground">
              {rows.length} ligne{rows.length > 1 ? "s" : ""} · {active.length} colonne
              {active.length > 1 ? "s" : ""}
            </p>
            <Button
              disabled={active.length === 0 || rows.length === 0}
              className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:from-emerald-700 hover:to-teal-700"
              onClick={download}
            >
              <Download /> Télécharger le CSV
            </Button>
          </div>
        </Panel>
      )}
    </>
  );
}
