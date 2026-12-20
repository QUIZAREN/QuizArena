import { describe, expect, it } from "vitest";

import { countAnswered, formatTime, isTimeCritical, scorePercent } from "@/lib/quiz";

describe("quiz rules", () => {
  it("turns the timer red only under 5 minutes", () => {
    expect(isTimeCritical(300)).toBe(false);
    expect(isTimeCritical(299)).toBe(true);
  });

  it("formats the countdown as mm:ss", () => {
    expect(formatTime(20 * 60)).toBe("20:00");
    expect(formatTime(65)).toBe("01:05");
  });

  it("counts answered questions and leaves blanks out", () => {
    expect(countAnswered({ 0: 1, 3: 0 }, 10)).toBe(2);
  });

  it("scores the share of correct answers", () => {
    expect(scorePercent([1, 1, 0, 2], { 0: 1, 1: 0, 2: 0 })).toBe(50);
  });
});
