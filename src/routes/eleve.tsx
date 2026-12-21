import { createFileRoute, Outlet } from "@tanstack/react-router";
import { CalendarDays, FileText, Home, ListChecks, TrendingUp } from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";

export const Route = createFileRoute("/eleve")({ component: StudentLayout });

const groups: NavGroup[] = [
  {
    title: null,
    items: [
      { to: "/eleve", label: "Accueil", icon: Home },
      { to: "/eleve/quiz", label: "Quiz disponibles", icon: ListChecks },
      { to: "/eleve/pdf", label: "Réviser depuis un PDF", icon: FileText },
      { to: "/eleve/plan", label: "Plan de révision", icon: CalendarDays },
      { to: "/eleve/performances", label: "Mes performances", icon: TrendingUp },
    ],
  },
];

function StudentLayout() {
  return (
    <RequireRole allowedRoles={["student"]} loginRole="eleve">
      <SpaceShell module="Espace élève" groups={groups}>
        <Outlet />
      </SpaceShell>
    </RequireRole>
  );
}
