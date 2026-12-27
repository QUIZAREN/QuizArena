import { createFileRoute, Outlet } from "@tanstack/react-router";
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Download,
  FilePenLine,
  FileText,
  Home,
  Library,
  MessageSquare,
  PieChart,
  PlusCircle,
  Trophy,
  Upload,
  UserCircle,
  Users,
} from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";
import { useI18n } from "@/lib/i18n/i18n-context";

export const Route = createFileRoute("/enseignant")({ component: TeacherLayout });

function TeacherLayout() {
  const { dict, locale } = useI18n();
  const groups: NavGroup[] = [
    {
      title: dict.nav.teacher.groupQuizzes,
      items: [
        { to: "/enseignant", label: dict.nav.teacher.home, icon: Home },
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
        { to: "/enseignant/classement", label: dict.nav.teacher.leaderboard, icon: Trophy },
        { to: "/enseignant/export", label: dict.nav.teacher.export, icon: Download },
      ],
    },
    {
      title: locale === "en" ? "Account" : "Compte",
      items: [
        {
          to: "/enseignant/profil",
          label: locale === "en" ? "My profile" : "Mon profil",
          icon: UserCircle,
        },
        {
          to: "/enseignant/messagerie",
          label: locale === "en" ? "Messages" : "Messagerie",
          icon: MessageSquare,
        },
      ],
    },
  ];

  return (
    <RequireRole allowedRoles={["teacher"]} loginRole="enseignant" requireApproved>
      <div className="teacher-space">
        <SpaceShell module={dict.roles.teacherSpace} groups={groups}>
          <Outlet />
        </SpaceShell>
      </div>
    </RequireRole>
  );
}
