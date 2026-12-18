type NicknameGender = "MALE" | "FEMALE" | "OTHER" | null;

const NICKNAMES: Record<Exclude<NicknameGender, null>, readonly string[]> = {
  FEMALE: ["Sweety", "Bujji", "Puppy", "Chinni", "Bangaram", "Cutie", "Honey", "Dolly", "Angel", "Laddu"],
  MALE: ["Rocky", "Sunny", "Buddy", "Champ", "Bujjigadu", "Tiger", "Lucky", "Mithra", "Hero", "Chinnu"],
  OTHER: ["Sparky", "Sunny", "Buddy", "Mithra", "Chinni", "Lucky", "Star", "Angel", "Bujji", "Champ"],
};

/** Choose a friendly nickname once; callers persist the result on the user. */
export function assignNickname(gender: NicknameGender, random: () => number = Math.random): string {
  const options = NICKNAMES[gender ?? "OTHER"];
  const index = Math.min(options.length - 1, Math.max(0, Math.floor(random() * options.length)));
  return options[index]!;
}

export function isDefaultNickname(value: string | null | undefined): boolean {
  const nickname = value?.trim().toLocaleLowerCase();
  return !nickname || nickname === "new member";
}
