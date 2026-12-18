export type PromptCategory = "warm-up" | "everyday" | "dreams" | "playful";

export const promptCategories: { id: PromptCategory; label: string; prompts: string[] }[] = [
  { id: "warm-up", label: "Warm up", prompts: ["What is one small thing that made you smile this week?", "Which song always puts you in a better mood?", "What is your ideal way to spend a slow Sunday?", "What is something you are looking forward to?", "Which food feels like home to you?"] },
  { id: "everyday", label: "Everyday life", prompts: ["What is a skill you use more often than people expect?", "What is your favorite local place to take a friend?", "What is a routine you would recommend to anyone?", "What is something you recently learned about yourself?", "What is the best conversation you have had lately?"] },
  { id: "dreams", label: "Big ideas", prompts: ["If you could spend a month learning anything, what would you choose?", "What would you like your life to have more room for?", "Which place would you love to understand beyond the tourist view?", "What is an idea you keep coming back to?", "What would you try if you knew you could learn as you go?"] },
  { id: "playful", label: "Just for fun", prompts: ["Would you rather explore a night market or a quiet mountain trail? Why?", "What fictional world would you visit for one day?", "If your week had a soundtrack, what would its opening song be?", "What is a harmless hill you are willing to die on?", "Which animal would make the funniest flatmate?"] },
];

/** Returns a random unused card, starting a fresh round only after the deck is exhausted. */
export function drawPromptIndex(usedIndices: number[], promptCount: number, random: () => number = Math.random): { index: number; usedIndices: number[] } {
  if (!Number.isInteger(promptCount) || promptCount < 1) throw new RangeError("A prompt deck must contain at least one card.");
  const validUsed = [...new Set(usedIndices)].filter((index) => Number.isInteger(index) && index >= 0 && index < promptCount);
  const available = Array.from({ length: promptCount }, (_, index) => index).filter((index) => !validUsed.includes(index));
  const pool = available.length > 0 ? available : Array.from({ length: promptCount }, (_, index) => index);
  const randomValue = Math.min(Math.max(random(), 0), 0.9999999999999999);
  const index = pool[Math.floor(randomValue * pool.length)];
  return { index, usedIndices: available.length > 0 ? [...validUsed, index] : [index] };
}
