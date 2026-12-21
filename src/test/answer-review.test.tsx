import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import {
  AnswerCorrectionCard,
  AttemptSmartGuardSummaryBadge,
  FRAUD_SUSPICION_LABEL,
  SMARTGUARD_PENALIZED_LABEL,
} from "@/components/qa/attempt-answer-review";
import type { CorrectionItem } from "@/lib/api/attempts";

afterEach(() => cleanup());

const baseItem: CorrectionItem = {
  question_id: "q-1",
  position: 0,
  prompt: "Combien font 1/2 + 1/4 ?",
  explanation: null,
  points: 2,
  earned_points: 2,
  selected_choice_id: "c-2",
  is_correct: true,
  is_unanswered: false,
  choices: [
    { id: "c-1", position: 0, label: "2/6", is_correct: false },
    { id: "c-2", position: 1, label: "3/4", is_correct: true },
  ],
};

describe("Teacher & Student Answer Review SmartGuard Penalties", () => {
  it("shows 0 points and SmartGuard penalty notice after 1st violation", () => {
    render(
      <AnswerCorrectionCard
        index={0}
        item={{
          ...baseItem,
          earned_points: 0,
          is_correct: false,
          smartguard_violation_count: 1,
          smartguard_status: "penalized",
          smartguard_reason: "L’onglet du quiz a été masqué",
          smartguard_events: [
            {
              id: "ev-1",
              event_type: "tab_hidden",
              category: "behavioral",
              outcome: "detected",
              elapsed_quiz_seconds: 15,
              occurred_at: "2026-12-21T12:00:00Z",
            },
          ],
        }}
      />,
    );

    expect(screen.getByText(/0 \/ 2 pts \(score ramené à 0 par SmartGuard\)/)).toBeInTheDocument();
    expect(screen.getByText(/Pénalisé SmartGuard \(0 pt\)/)).toBeInTheDocument();
    expect(screen.getByText(/1re violation SmartGuard de la tentative/)).toBeInTheDocument();
    expect(screen.getByText(/Motif principal : L’onglet du quiz a été masqué/)).toBeInTheDocument();
  });

  it("shows 'Invalide – Suspicion de fraude' and reason after 2nd attempt violation (even on a different question)", () => {
    render(
      <AnswerCorrectionCard
        index={1}
        item={{
          ...baseItem,
          earned_points: 0,
          is_correct: false,
          smartguard_violation_count: 1,
          smartguard_status: "invalidated",
          smartguard_reason: "Tentative de copie bloquée",
          smartguard_events: [
            {
              id: "ev-2",
              event_type: "clipboard_copy",
              category: "preventive",
              outcome: "blocked",
              elapsed_quiz_seconds: 18,
              occurred_at: "2026-12-21T12:00:08Z",
            },
          ],
        }}
      />,
    );

    expect(screen.getByText(FRAUD_SUSPICION_LABEL)).toBeInTheDocument();
    expect(screen.getByText(/0 \/ 2 pts \(score ramené à 0 par SmartGuard\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/Réponse invalidée — 2e\+ violation SmartGuard détectée pendant l’épreuve/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Motif principal : Tentative de copie bloquée/)).toBeInTheDocument();
  });

  it("renders summary badge consistently for results tables", () => {
    const { rerender } = render(
      <AttemptSmartGuardSummaryBadge hasFraudSuspicion={false} penalizedCount={1} />,
    );
    expect(screen.getByText(SMARTGUARD_PENALIZED_LABEL)).toBeInTheDocument();

    rerender(<AttemptSmartGuardSummaryBadge hasFraudSuspicion={true} penalizedCount={0} />);
    expect(screen.getByText(FRAUD_SUSPICION_LABEL)).toBeInTheDocument();
  });

  it("verifies migration 000008 ignores preventive events for penalties while counting behavioral ones", () => {
    const sql007 = fs.readFileSync(
      path.resolve(
        __dirname,
        "../../supabase/migrations/20261221000007_smartguard_answer_penalties.sql",
      ),
      "utf8",
    );
    const sql008 = fs.readFileSync(
      path.resolve(
        __dirname,
        "../../supabase/migrations/20261221000008_smartguard_behavioral_only_penalties.sql",
      ),
      "utf8",
    );
    expect(sql007).toContain(
      "if v_ans.id is not null and v_ans.smartguard_status in ('penalized', 'invalidated') then",
    );
    expect(sql008).toContain(
      "v_is_behavioral := p_event_type in ('window_blur', 'tab_hidden', 'fullscreen_exit');",
    );
    expect(sql008).toContain("if v_inserted_id is null or not v_is_behavioral then");
    expect(sql008).toContain("return true;");
  });
});
