import { createFileRoute, Outlet } from "@tanstack/react-router";
import {
  Activity,
  Award,
  BarChart3,
  CalendarClock,
  Download,
  FileText,
  GraduationCap,
  Home,
  Library,
  ListChecks,
  PencilLine,
  PieChart,
  PlusCircle,
  Sparkles,
  Trophy,
  Upload,
  User,
  Users,
} from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";

export const Route = createFileRoute("/enseignant")({ component: TeacherLayout });

const groups: NavGroup[] = [
  {
    title: "Gestion des quiz",
    items: [
      { to: "/enseignant", label: "Accueil", icon: Home },
      { to: "/enseignant/classes", label: "Classes et groupes", icon: GraduationCap },
      { to: "/enseignant/emploi-du-temps", label: "Emploi du temps", icon: CalendarClock },
      { to: "/enseignant/quiz", label: "Mes quiz", icon: ListChecks },
      { to: "/enseignant/nouveau-quiz", label: "Nouveau quiz", icon: PlusCircle },
      { to: "/enseignant/editeur", label: "Éditeur de questions", icon: PencilLine },
      { to: "/enseignant/banque", label: "Banque de questions", icon: Library },
      { to: "/enseignant/importer", label: "Importer", icon: Upload },
      { to: "/enseignant/questions-pretes", label: "Questions prêtes à l’emploi", icon: Sparkles },
      { to: "/enseignant/pdf", label: "Questions à partir d’un PDF", icon: FileText },
    ],
  },
  {
    title: "Suivi et résultats",
    items: [
      { to: "/enseignant/suivi", label: "Suivi des épreuves", icon: Activity },
      { to: "/enseignant/resultats", label: "Accueil résultats", icon: BarChart3 },
      { to: "/enseignant/resultats-eleves", label: "Résultats des élèves", icon: Users },
      { to: "/enseignant/analyses", label: "Analyses de la classe", icon: PieChart },
      { to: "/enseignant/fiche-eleve", label: "Fiche d’un élève", icon: User },
      { to: "/enseignant/classement", label: "Classement", icon: Trophy },
      { to: "/enseignant/succes", label: "Niveaux et progression", icon: Award },
      { to: "/enseignant/export", label: "Export CSV", icon: Download },
    ],
  },
];

function TeacherLayout() {
  return (
    <RequireRole allowedRoles={["teacher"]} loginRole="enseignant" requireApproved>
      <SpaceShell module="Espace enseignant" groups={groups}>
        <Outlet />
      </SpaceShell>
    </RequireRole>
  );
}
