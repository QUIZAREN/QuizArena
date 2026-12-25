import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";

import { RequireRole } from "@/lib/auth/route-guard";
import * as authContext from "@/lib/auth/auth-context";
import type { ProfileRow } from "@/lib/supabase/database.types";
import { routeTree } from "@/routeTree.gen";

// Minimal link mock for isolated RequireRole unit rendering
vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({
      children,
      ...props
    }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
      <a href={typeof props.to === "string" ? props.to : "#"} {...props}>
        {children}
      </a>
    ),
  };
});

function makeProfile(overrides: Partial<ProfileRow>): ProfileRow {
  return {
    id: "user-1",
    email: "user@ecole.fr",
    full_name: "Test User",
    role: "student",
    account_status: "approved",
    subject: null,
    grade_level: "5e",
    total_earned_points: 0,
    approved_by: null,
    approved_at: null,
    created_at: "2026-12-21T00:00:00Z",
    updated_at: "2026-12-21T00:00:00Z",
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RequireRole authorization guard", () => {
  it("shows honest Supabase configuration notice when not configured", () => {
    vi.spyOn(authContext, "useAuth").mockReturnValue({
      configured: false,
      loading: false,
      session: null,
      user: null,
      profile: null,
      refreshProfile: async () => null,
      signOut: async () => {},
    });

    render(
      <RequireRole allowedRoles={["teacher"]} loginRole="enseignant">
        <div>Secret Teacher Area</div>
      </RequireRole>,
    );

    expect(screen.getByText("Configuration Supabase requise")).toBeInTheDocument();
    expect(screen.queryByText("Secret Teacher Area")).not.toBeInTheDocument();
  });

  it("blocks unauthenticated users", () => {
    vi.spyOn(authContext, "useAuth").mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      refreshProfile: async () => null,
      signOut: async () => {},
    });

    render(
      <RequireRole allowedRoles={["student"]} loginRole="eleve">
        <div>Student Content</div>
      </RequireRole>,
    );

    expect(screen.getByText("Connexion requise")).toBeInTheDocument();
    expect(screen.queryByText("Student Content")).not.toBeInTheDocument();
  });

  it("blocks pending teacher accounts from entering teacher workspace", () => {
    vi.spyOn(authContext, "useAuth").mockReturnValue({
      configured: true,
      loading: false,
      session: {} as never,
      user: {} as never,
      profile: makeProfile({ role: "teacher", account_status: "pending" }),
      refreshProfile: async () => null,
      signOut: async () => {},
    });

    render(
      <RequireRole allowedRoles={["teacher"]} loginRole="enseignant" requireApproved>
        <div>Teacher Workspace</div>
      </RequireRole>,
    );

    expect(screen.getByText("Compte en attente de validation")).toBeInTheDocument();
    expect(screen.queryByText("Teacher Workspace")).not.toBeInTheDocument();
  });

  it("blocks students from accessing teacher routes", () => {
    vi.spyOn(authContext, "useAuth").mockReturnValue({
      configured: true,
      loading: false,
      session: {} as never,
      user: {} as never,
      profile: makeProfile({ role: "student", account_status: "approved" }),
      refreshProfile: async () => null,
      signOut: async () => {},
    });

    render(
      <RequireRole allowedRoles={["teacher"]} loginRole="enseignant">
        <div>Teacher Workspace</div>
      </RequireRole>,
    );

    expect(screen.getByText("Accès refusé")).toBeInTheDocument();
    expect(screen.queryByText("Teacher Workspace")).not.toBeInTheDocument();
  });

  it("allows approved teachers into teacher routes", () => {
    vi.spyOn(authContext, "useAuth").mockReturnValue({
      configured: true,
      loading: false,
      session: {} as never,
      user: {} as never,
      profile: makeProfile({ role: "teacher", account_status: "approved" }),
      refreshProfile: async () => null,
      signOut: async () => {},
    });

    render(
      <RequireRole allowedRoles={["teacher"]} loginRole="enseignant" requireApproved>
        <div>Teacher Workspace</div>
      </RequireRole>,
    );

    expect(screen.getByText("Teacher Workspace")).toBeInTheDocument();
  });

  it("blocks approved teachers from accessing admin routes", () => {
    vi.spyOn(authContext, "useAuth").mockReturnValue({
      configured: true,
      loading: false,
      session: {} as never,
      user: {} as never,
      profile: makeProfile({ role: "teacher", account_status: "approved" }),
      refreshProfile: async () => null,
      signOut: async () => {},
    });

    render(
      <RequireRole allowedRoles={["admin"]} loginRole="admin">
        <div>Admin Classes Area</div>
      </RequireRole>,
    );

    expect(screen.getByText("Accès refusé")).toBeInTheDocument();
    expect(screen.queryByText("Admin Classes Area")).not.toBeInTheDocument();
  });
});

describe("Complete route tree coverage", () => {
  const routes = [
    "/",
    "/connexion/enseignant",
    "/connexion/eleve",
    "/connexion/admin",
    "/inscription/enseignant",
    "/inscription/eleve",
    "/en-attente",
    "/admin/enseignants",
    "/admin/classes",
    "/eleve",
    "/eleve/quiz",
    "/eleve/consignes",
    "/eleve/performances",
    "/eleve/plan",
    "/eleve/pdf",
    "/passer-le-quiz",
    "/enseignant",
    "/enseignant/quiz",
    "/enseignant/nouveau-quiz",
    "/enseignant/editeur",
    "/enseignant/banque",
    "/enseignant/importer",
    "/enseignant/questions-pretes",
    "/enseignant/pdf",
    "/enseignant/suivi",
    "/enseignant/resultats",
    "/enseignant/resultats-eleves",
    "/enseignant/analyses",
    "/enseignant/fiche-eleve",
    "/enseignant/classement",
    "/enseignant/succes",
    "/enseignant/export",
  ];

  it.each(routes)("matches route %s cleanly", (url) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes(url);
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
