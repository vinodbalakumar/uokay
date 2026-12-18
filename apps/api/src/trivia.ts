export const TRIVIA_ROUND_SECONDS = 25;
export const TRIVIA_QUESTIONS = [
  { id: "uokay-trivia-1", prompt: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter", "Mercury"], correctOptionIndex: 1 },
  { id: "uokay-trivia-2", prompt: "Which Indian city is home to the Gateway of India?", options: ["Chennai", "Kolkata", "Mumbai", "Kochi"], correctOptionIndex: 2 },
  { id: "uokay-trivia-3", prompt: "What is the chemical symbol for gold?", options: ["Ag", "Go", "Gd", "Au"], correctOptionIndex: 3 },
  { id: "uokay-trivia-4", prompt: "Which ocean lies east of India?", options: ["Pacific Ocean", "Indian Ocean", "Arctic Ocean", "Atlantic Ocean"], correctOptionIndex: 0 },
  { id: "uokay-trivia-5", prompt: "How many sides does a hexagon have?", options: ["Five", "Six", "Seven", "Eight"], correctOptionIndex: 1 },
];

export function shouldRevealTriviaRound(playerCount: number, answersCount: number, roundEndsAt: Date, now = new Date()): boolean {
  return answersCount >= playerCount || roundEndsAt.getTime() <= now.getTime();
}
