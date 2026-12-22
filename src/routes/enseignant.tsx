import { createFileRoute, Outlet } from "@tanstack/react-router";
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Download,
  FilePenLine,
  FileText,
  GraduationCap,
  Home,
  Library,
  PieChart,
  PlusCircle,
  Trophy,
  Upload,
  User,
  Users,
} from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";
import { useI18n } from "@/lib/i18n/i18n-context";

export const Route = createFileRoute("/enseignant")({ component: TeacherLayout });

function TeacherLayout() {
  const { dict } = useI18n();
  const groups: NavGroup[] = [
    {
      title: dict.nav.teacher.groupQuizzes,
      items: [
        { to: "/enseignant", label: dict.nav.teacher.home, icon: Home },
        { to: "/enseignant/classes", label: dict.nav.teacher.classes, icon: GraduationCap },
        {
          to: "/enseignant/emploi-du-temps",
          label: dict.nav.teacher.timetable,
          icon: CalendarClock,
        },
        { to: "/enseignant/quiz", label: dict.nav.teacher.quizzes, icon: ClipboardCheck },
        { to: "/enseignant/nouveau-quiz", label: dict.nav.teacher.newQuiz, icon: PlusCircle },
        { to: "/enseignant/editeur", label: dict.nav.teacher.editor, icon: FilePenLine },
        { to: "/enseignant/banque", label: dict.nav.teacher.bank, icon: Library },
        { to: "/enseignant/importer", label: dict.nav.teacher.import, icon: Upload },
        {
          to: "/enseignant/questions-pretes",
          label: dict.nav.teacher.readyQuestions,
          icon: BookOpen,
        },
        { to: "/enseignant/pdf", label: dict.nav.teacher.pdf, icon: FileText },
      ],
    },
    {
      title: dict.nav.teacher.groupTracking,
      items: [
        { to: "/enseignant/suivi", label: dict.nav.teacher.monitoring, icon: Activity },
        { to: "/enseignant/resultats", label: dict.nav.teacher.resultsHome, icon: BarChart3 },
        { to: "/enseignant/resultats-eleves", label: dict.nav.teacher.studentResults, icon: Users },
        { to: "/enseignant/analyses", label: dict.nav.teacher.analytics, icon: PieChart },
        { to: "/enseignant/fiche-eleve", label: dict.nav.teacher.studentProfile, icon: User },
        { to: "/enseignant/classement", label: dict.nav.teacher.leaderboard, icon: Trophy },
        { to: "/enseignant/succes", label: dict.nav.teacher.levels, icon: Award },
        { to: "/enseignant/export", label: dict.nav.teacher.export, icon: Download },
      ],
    },
  ];

  return (
    <RequireRole allowedRoles={["teacher"]} loginRole="enseignant" requireApproved>
      <SpaceShell module={dict.roles.teacherSpace} groups={groups}>
        <Outlet />
      </SpaceShell>
    </RequireRole>
  );
}
