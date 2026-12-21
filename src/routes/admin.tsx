import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";

import { SpaceShell, type NavGroup } from "@/components/qa/shell";
import { RequireRole } from "@/lib/auth/route-guard";

export const Route = createFileRoute("/admin")({ component: AdminLayout });

const groups: NavGroup[] = [
  {
    title: "Administration",
    items: [{ to: "/admin/enseignants", label: "Comptes enseignants", icon: ShieldCheck }],
  },
];

function AdminLayout() {
  return (
    <RequireRole allowedRoles={["admin"]} loginRole="admin">
      <SpaceShell module="Administration" groups={groups}>
        <Outlet />
      </SpaceShell>
    </RequireRole>
  );
}
