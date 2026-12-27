import { createFileRoute, Outlet } from "@tanstack/react-router";
import { GraduationCap, LayoutDashboard, MessageSquare, ShieldCheck } from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";
import { useI18n } from "@/lib/i18n/i18n-context";

export const Route = createFileRoute("/admin")({ component: AdminLayout });

function AdminLayout() {
  const { dict } = useI18n();
  const groups: NavGroup[] = [
    {
      title: dict.nav.admin.group,
      items: [
        { to: "/admin", label: "Tableau de bord", icon: LayoutDashboard },
        { to: "/admin/classes", label: dict.nav.admin.classes, icon: GraduationCap },
        { to: "/admin/enseignants", label: dict.nav.admin.teachers, icon: ShieldCheck },
        { to: "/admin/messagerie", label: "Messagerie", icon: MessageSquare },
      ],
    },
  ];

  return (
    <RequireRole allowedRoles={["admin"]} loginRole="admin">
      <SpaceShell module={dict.roles.adminSpace} groups={groups}>
        <Outlet />
      </SpaceShell>
    </RequireRole>
  );
}
