import { createFileRoute, Outlet } from "@tanstack/react-router";
import {
  CalendarDays,
  ClipboardList,
  FileText,
  Home,
  ListChecks,
  Play,
  TrendingUp,
} from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";

export const Route = createFileRoute("/eleve")({ component: StudentLayout });

const groups: NavGroup[] = [
  {
    title: null,
    items: [
      { to: "/eleve", label: "Accueil", icon: Home },
      { to: "/eleve/quiz", label: "Quiz disponibles", icon: ListChecks },
      { to: "/eleve/consignes", label: "Consignes", icon: ClipboardList },
      { to: "/passer-le-quiz", label: "Passer le quiz", icon: Play },
      { to: "/eleve/pdf", label: "Réviser depuis un PDF", icon: FileText },
      { to: "/eleve/plan", label: "Plan de révision", icon: CalendarDays },
      { to: "/eleve/performances", label: "Mes performances", icon: TrendingUp },
    ],
  },
];

function StudentLayout() {
  return (
    <SpaceShell module="Espace élève" groups={groups}>
      <Outlet />
    </SpaceShell>
  );
}
