export const CRITICAL_SECONDS = 5 * 60;

/** The countdown turns red under 5 minutes. */
export function isTimeCritical(secondsLeft: number): boolean {
  return secondsLeft < CRITICAL_SECONDS;
}

export function formatTime(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export type Answers = Record<number, number>;

export function countAnswered(answers: Answers, total: number): number {
  let n = 0;
  for (let i = 0; i < total; i++) if (answers[i] !== undefined) n++;
  return n;
}

export function scorePercent(correct: readonly number[], answers: Answers): number {
  if (correct.length === 0) return 0;
  let good = 0;
  correct.forEach((c, i) => {
    if (answers[i] === c) good++;
  });
  return Math.round((good / correct.length) * 100);
}
