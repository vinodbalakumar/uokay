import { parseAvatarIllustration } from "./default-avatars";

const female = [
  require("../avatars/female/female_01.jpg"),
  require("../avatars/female/female_02.jpg"),
  require("../avatars/female/female_03.jpg"),
  require("../avatars/female/female_04.jpg"),
  require("../avatars/female/female_05.jpg"),
  require("../avatars/female/female_06.jpg"),
  require("../avatars/female/female_07.jpg"),
  require("../avatars/female/female_08.jpg"),
  require("../avatars/female/female_09.jpg"),
  require("../avatars/female/female_10.jpg"),
  require("../avatars/female/female_11.jpg"),
  require("../avatars/female/female_12.jpg"),
  require("../avatars/female/female_13.jpg"),
  require("../avatars/female/female_14.jpg"),
  require("../avatars/female/female_15.jpg"),
  require("../avatars/female/female_16.jpg"),
  require("../avatars/female/female_17.jpg"),
  require("../avatars/female/female_18.jpg"),
  require("../avatars/female/female_19.jpg"),
  require("../avatars/female/female_20.jpg"),
  require("../avatars/female/female_21.jpg"),
  require("../avatars/female/female_22.jpg"),
  require("../avatars/female/female_23.jpg"),
  require("../avatars/female/female_24.jpg"),
  require("../avatars/female/female_25.jpg"),
  require("../avatars/female/female_26.jpg"),
  require("../avatars/female/female_27.jpg"),
  require("../avatars/female/female_28.jpg"),
];
const male = [
  require("../avatars/male/male_01.jpg"),
  require("../avatars/male/male_02.jpg"),
  require("../avatars/male/male_03.jpg"),
  require("../avatars/male/male_04.jpg"),
  require("../avatars/male/male_05.jpg"),
  require("../avatars/male/male_06.jpg"),
  require("../avatars/male/male_07.jpg"),
  require("../avatars/male/male_08.jpg"),
  require("../avatars/male/male_09.jpg"),
  require("../avatars/male/male_10.jpg"),
  require("../avatars/male/male_11.jpg"),
  require("../avatars/male/male_12.jpg"),
  require("../avatars/male/male_13.jpg"),
  require("../avatars/male/male_14.jpg"),
  require("../avatars/male/male_15.jpg"),
  require("../avatars/male/male_16.jpg"),
  require("../avatars/male/male_17.jpg"),
  require("../avatars/male/male_18.jpg"),
  require("../avatars/male/male_19.jpg"),
  require("../avatars/male/male_20.jpg"),
  require("../avatars/male/male_21.jpg"),
  require("../avatars/male/male_22.jpg"),
  require("../avatars/male/male_23.jpg"),
  require("../avatars/male/male_24.jpg"),
  require("../avatars/male/male_25.jpg"),
  require("../avatars/male/male_26.jpg"),
  require("../avatars/male/male_27.jpg"),
];
const neutral = [
  require("../avatars/neutral/neutral_01.jpg"),
  require("../avatars/neutral/neutral_02.jpg"),
  require("../avatars/neutral/neutral_03.jpg"),
  require("../avatars/neutral/neutral_04.jpg"),
  require("../avatars/neutral/neutral_05.jpg"),
  require("../avatars/neutral/neutral_06.jpg"),
];

/** Returns bundled, approved local art for the persistent catalog key. */
export function bundledAvatarSource(assetKey?: string | null): number | null {
  const avatar = parseAvatarIllustration(assetKey);
  if (!avatar) return null;
  const collection = avatar.category === "FEMALE" ? female : avatar.category === "MALE" ? male : neutral;
  return collection[avatar.index - 1] ?? null;
}

export const BUNDLED_AVATAR_COUNTS = { FEMALE: female.length, MALE: male.length, NEUTRAL: neutral.length } as const;
