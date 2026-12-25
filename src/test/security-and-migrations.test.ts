import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const schemaSql = fs.readFileSync(
  path.join(root, "supabase/migrations/20261221000001_initial_schema.sql"),
  "utf8",
);
const rlsSql = fs.readFileSync(
  path.join(root, "supabase/migrations/20261221000002_rls_policies.sql"),
  "utf8",
);
const rpcSql = fs.readFileSync(
  path.join(root, "supabase/migrations/20261221000003_rpcs_and_views.sql"),
  "utf8",
);

const ALL_TABLES = [
  "profiles",
  "classes",
  "class_members",
  "questions",
  "question_choices",
  "quizzes",
  "quiz_questions",
  "quiz_assignments",
  "attempts",
  "attempt_answers",
  "smartguard_events",
];

describe("SQL schema & RLS security invariants", () => {
  it("enables Row Level Security and revokes anon access on every table", () => {
    for (const table of ALL_TABLES) {
      expect(rlsSql).toContain(`alter table public.${table} enable row level security;`);
      expect(rlsSql).toContain(`revoke all on public.${table} from anon;`);
    }
  });

  it("never grants students direct SELECT access to question_choices or questions", () => {
    expect(rlsSql).not.toMatch(/create policy "question_choices_student/i);
    expect(rlsSql).not.toMatch(/create policy "questions_student/i);
  });

  it("prevents admin self-registration and forces new teachers to pending", () => {
    expect(schemaSql).toContain("resolved_status := 'pending';");
    expect(schemaSql).toContain("resolved_role := 'student';");
  });

  it("blocks privilege escalation on profiles", () => {
    expect(rlsSql).toContain("prevent_profile_privilege_escalation");
    expect(rlsSql).toContain("Forbidden: role cannot be modified.");
    expect(rlsSql).toContain("Forbidden: account status cannot be modified.");
    expect(rlsSql).toContain("Forbidden: earned points are managed server-side.");
  });

  it("forbids assignments on Révision assessments", () => {
    expect(schemaSql).toContain("Revision assessments are open to all students");
  });

  it("enforces Devoir expiration WITHOUT grading saved answers", () => {
    expect(rpcSql).toContain("expire_devoir_attempt_internal");
    expect(rpcSql).toContain("set status = 'expired'");
    expect(rpcSql).toContain("score_percent = null");
    expect(rpcSql).toContain("earned_points = null");
  });

  it("enforces fixed Test timing rules (15m / 3s / 25s) and withholds questions before start", () => {
    expect(schemaSql).toContain("early_open_minutes = 15");
    expect(schemaSql).toContain("countdown_seconds = 3");
    expect(schemaSql).toContain("question_duration_seconds = 25");
    expect(rpcSql).toContain("if v_phase = 'active' then");
  });

  it("sets fixed search_path on every SECURITY DEFINER function", () => {
    for (const sql of [schemaSql, rlsSql, rpcSql]) {
      const codeOnly = sql.replace(/--.*$/gm, "");
      const matches = codeOnly.match(/security definer/gi) ?? [];
      const searchPaths = codeOnly.match(/set search_path = public/gi) ?? [];
      expect(searchPaths.length).toBeGreaterThanOrEqual(matches.length);
    }
  });

  it("forbids SmartGuard event recording on Révision assessments", () => {
    expect(rpcSql).toContain("if v_quiz.assessment_type = 'revision' then");
  });

  it("contains zero hardcoded service role keys in src/", () => {
    const srcFiles = fs.readdirSync(path.join(root, "src"), { recursive: true }) as string[];
    for (const rel of srcFiles) {
      const full = path.join(root, "src", rel);
      if (fs.statSync(full).isFile() && /\.(ts|tsx)$/.test(rel)) {
        const text = fs.readFileSync(full, "utf8");
        expect(text).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY\s*=\s*["'][A-Za-z0-9]/);
      }
    }
  });

  it("restricts classes, class_members, and class_teachers management to admin in migration 000009", () => {
    const migration9 = fs.readFileSync(
      path.join(root, "supabase/migrations/20261221000009_admin_classes_multi_teachers.sql"),
      "utf8",
    );
    expect(migration9).toContain("alter table public.class_teachers enable row level security;");
    expect(migration9).toContain("revoke all on public.class_teachers from anon;");
    expect(migration9).toContain('drop policy if exists "classes_teacher_all" on public.classes;');
    expect(migration9).toContain(
      'drop policy if exists "class_members_teacher_all" on public.class_members;',
    );
    expect(migration9).toContain('create policy "classes_admin_all"');
    expect(migration9).toContain('create policy "class_members_admin_all"');
    expect(migration9).toContain('create policy "class_teachers_admin_all"');
  });
});
