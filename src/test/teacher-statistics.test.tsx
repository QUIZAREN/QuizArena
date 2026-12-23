import fs from "node:fs";
import path from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { fr } from "@/lib/i18n/locales/fr";
import { routeTree } from "@/routeTree.gen";

const enseignantLayoutSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.tsx"),
  "utf8",
);
const resultsListSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.resultats-eleves.tsx"),
  "utf8",
);
const studentProfileSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.fiche-eleve.tsx"),
  "utf8",
);
const classementSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.classement.tsx"),
  "utf8",
);
const succesSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.succes.tsx"),
  "utf8",
);

describe("Teacher Suivi et résultats navigation & pages", () => {
  it("exposes exactly the 6 expected entries in the Suivi et résultats sidebar group", () => {
    expect(fr.nav.teacher.monitoring).toBe("Suivi des épreuves");
    expect(fr.nav.teacher.resultsHome).toBe("Tableau de bord des résultats");
    expect(fr.nav.teacher.studentResults).toBe("Résultats des élèves");
    expect(fr.nav.teacher.analytics).toBe("Analyses et progression");
    expect(fr.nav.teacher.leaderboard).toBe("Classement et distinctions");
    expect(fr.nav.teacher.export).toBe("Export des résultats");

    const expectedRoutes = [
      "/enseignant/suivi",
      "/enseignant/resultats",
      "/enseignant/resultats-eleves",
      "/enseignant/analyses",
      "/enseignant/classement",
      "/enseignant/export",
    ];
    for (const r of expectedRoutes) {
      expect(enseignantLayoutSource).toContain(`to: "${r}"`);
    }

    expect(enseignantLayoutSource).not.toContain("/enseignant/fiche-eleve");
    expect(enseignantLayoutSource).not.toContain("/enseignant/succes");
  });

  it("matches all 6 statistics routes plus student profile with real studentId", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const urls = [
      "/enseignant/suivi",
      "/enseignant/resultats",
      "/enseignant/resultats-eleves",
      "/enseignant/analyses",
      "/enseignant/classement",
      "/enseignant/export",
      "/enseignant/fiche-eleve?studentId=11111111-1111-1111-1111-111111111111",
      "/enseignant/succes",
    ];
    for (const url of urls) {
      const matches = router.matchRoutes(url);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });

  it("links student results directly to /enseignant/fiche-eleve with real student_id", () => {
    expect(resultsListSource).toContain('to="/enseignant/fiche-eleve"');
    expect(resultsListSource).toContain("search={{ studentId: r.student_id }}");
  });

  it("includes required individual student statistics sections and merges levels into classement", () => {
    expect(studentProfileSource).toContain("Informations générales & progression");
    expect(studentProfileSource).toContain("Évolution des performances");
    expect(studentProfileSource).toContain("Points forts");
    expect(studentProfileSource).toContain("Points à renforcer");
    expect(studentProfileSource).toContain("Historique des épreuves");

    expect(classementSource).toContain("Niveaux et progression");
    expect(classementSource).toContain("Leaderboard");
    expect(succesSource).toContain('<Navigate to="/enseignant/classement" replace />');
  });
});
