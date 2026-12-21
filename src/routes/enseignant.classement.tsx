import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { Leaderboard } from "@/components/qa/gamification";
import { PageHeader, SelectField } from "@/components/qa/kit";
import { getLeaderboard } from "@/lib/api/analytics";
import { listTeacherClasses } from "@/lib/api/classes";
import { useAuth } from "@/lib/auth/auth-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/classement")({
  head: () =>
    seo("Classement", "Classement des élèves de vos classes par points gagnés et moyenne."),
  component: Classement,
});

function Classement() {
  const { profile } = useAuth();
  const [className, setClassName] = useState("Toutes mes classes");

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const classes = classesQuery.data ?? [];
  const selectedClass = classes.find((c) => c.name === className) ?? null;

  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard", "teacher", selectedClass?.id ?? "all"],
    queryFn: () => getLeaderboard(selectedClass?.id ?? null),
    enabled: Boolean(profile?.id),
  });

  return (
    <>
      <PageHeader
        title="Classement"
        subtitle="Mis à jour automatiquement après chaque quiz remis (100 pts / niveau)."
      />
      {classes.length > 0 ? (
        <div className="mb-4 max-w-sm">
          <SelectField
            id="class-filter"
            label="Classe"
            value={className}
            onValueChange={setClassName}
            options={["Toutes mes classes", ...classes.map((c) => c.name)]}
          />
        </div>
      ) : null}
      {leaderboardQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement du classement…
        </div>
      ) : (
        <Leaderboard rows={leaderboardQuery.data ?? []} />
      )}
    </>
  );
}
