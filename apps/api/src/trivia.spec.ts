import { shouldRevealTriviaRound, TRIVIA_QUESTIONS } from "./trivia.js";
import { summarizeTeams } from "./room-games.service.js";

describe("room trivia rules", () => {
  it("reveals answers once all players answer or the server deadline passes", () => {
    const deadline = new Date(Date.now() + 10_000);
    expect(shouldRevealTriviaRound(2, 1, deadline)).toBe(false);
    expect(shouldRevealTriviaRound(2, 2, deadline)).toBe(true);
    expect(shouldRevealTriviaRound(2, 0, new Date(Date.now() - 1))).toBe(true);
  });

  it("keeps five rounds with four answer choices each", () => {
    expect(TRIVIA_QUESTIONS).toHaveLength(5);
    for (const question of TRIVIA_QUESTIONS) {
      expect(question.options).toHaveLength(4);
      expect(question.correctOptionIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctOptionIndex).toBeLessThan(question.options.length);
    }
  });

  it("marks one winning team and leaves tied scores as a draw", () => {
    const winning = summarizeTeams([{ teamNumber: 1, score: 4 }, { teamNumber: 2, score: 2 }], "COMPLETED");
    expect(winning.map((team) => team.winner)).toEqual([true, false]);
    const tied = summarizeTeams([{ teamNumber: 1, score: 3 }, { teamNumber: 2, score: 3 }], "COMPLETED");
    expect(tied.map((team) => team.winner)).toEqual([false, false]);
  });
});
