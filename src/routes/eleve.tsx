import { createFileRoute, Outlet } from "@tanstack/react-router";
import { BarChart3, CalendarDays, FileText, Home, ListChecks, MessageSquare } from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";
import { useI18n } from "@/lib/i18n/i18n-context";

export const Route = createFileRoute("/eleve")({ component: StudentLayout });

function StudentLayout() {
  const { dict } = useI18n();
  const groups: NavGroup[] = [
    {
      title: null,
      items: [
        { to: "/eleve", label: dict.nav.student.home, icon: Home },
        { to: "/eleve/quiz", label: dict.nav.student.quizzes, icon: ListChecks },
        { to: "/eleve/pdf", label: dict.nav.student.pdf, icon: FileText },
        { to: "/eleve/plan", label: dict.nav.student.plan, icon: CalendarDays },
        { to: "/eleve/performances", label: dict.nav.student.performances, icon: BarChart3 },
        { to: "/eleve/messagerie", label: "Messagerie", icon: MessageSquare },
      ],
    },
  ];

  return (
    <RequireRole allowedRoles={["student"]} loginRole="eleve">
      <div className="student-space">
        <SpaceShell module={dict.roles.studentSpace} groups={groups}>
          <Outlet />
        </SpaceShell>
      </div>
    </RequireRole>
  );
}
