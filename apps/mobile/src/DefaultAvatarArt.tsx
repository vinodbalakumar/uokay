import React from "react";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { parseAvatarIllustration, type AvatarIllustration } from "./default-avatars";
import { avatarPalettes, colors as themeColors } from "./theme";

const { backgrounds, skins, hairs, clothes, accents, details } = avatarPalettes;

type Props = { assetKey?: string | null; width: number; height: number; borderRadius?: number };

/** Lightweight original vector portraits keyed by the persisted avatar catalog assetKey. */
export function DefaultAvatarArt({ assetKey, width, height, borderRadius = 0 }: Props) {
  const avatar = parseAvatarIllustration(assetKey);
  if (!avatar) return null;
  const colors = paletteFor(avatar);
  const female = avatar.category === "FEMALE";
  const neutral = avatar.category === "NEUTRAL";
  const hairStyle = (avatar.index - 1) % (female ? 5 : 6);
  const beardStyle = female || neutral ? 0 : (avatar.index - 1) % 5;
  const hasGlasses = avatar.index % 6 === 0;
  const hasEarrings = female && avatar.index % 4 !== 0;
  const hasBindi = female && avatar.index % 7 === 0;

  return <Svg width={width} height={height} viewBox="0 0 100 100">
    <Defs>
      <LinearGradient id="avatar-bg" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.background} /><Stop offset="1" stopColor={colors.backgroundEnd} /></LinearGradient>
      <LinearGradient id="avatar-shirt" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={colors.clothing} /><Stop offset="1" stopColor={colors.clothingShade} /></LinearGradient>
    </Defs>
    <Rect width="100" height="100" fill="url(#avatar-bg)" />
    <Circle cx="50" cy="42" r="37" fill={themeColors.white} opacity="0.23" />
    <Circle cx="15" cy="20" r="2.5" fill={colors.accent} opacity="0.7" />
    <Circle cx="84" cy="28" r="2" fill={colors.accent} opacity="0.55" />
    <Path d="M13 100 C15 82 28 74 40 72 L60 72 C75 75 86 84 88 100Z" fill="url(#avatar-shirt)" />
    <Path d="M42 69 L58 69 L60 80 Q50 87 40 80Z" fill={colors.skinShade} />
    {hairBackPath(avatar, hairStyle, colors.hair)}
    <Ellipse cx="28" cy="49" rx="4.5" ry="7" fill={colors.skin} />
    <Ellipse cx="72" cy="49" rx="4.5" ry="7" fill={colors.skin} />
    <Ellipse cx="50" cy="47" rx="20" ry="26" fill={colors.skin} />
    <Path d="M31 44 C29 29 38 19 51 19 C65 19 72 29 70 44 C65 39 64 34 60 31 C52 38 43 40 31 40Z" fill={colors.hair} />
    {hairFrontDetail(avatar, hairStyle, colors.hair, female)}
    <Path d="M38 45 Q43 42 47 45" fill="none" stroke={colors.hair} strokeWidth="1.7" strokeLinecap="round" />
    <Path d="M53 45 Q58 42 62 45" fill="none" stroke={colors.hair} strokeWidth="1.7" strokeLinecap="round" />
    <Ellipse cx="43" cy="49" rx="2.2" ry="2.6" fill={details.white} />
    <Ellipse cx="58" cy="49" rx="2.2" ry="2.6" fill={details.white} />
    <Circle cx="43.5" cy="49.6" r="1.15" fill={details.pupil} />
    <Circle cx="57.5" cy="49.6" r="1.15" fill={details.pupil} />
    <Path d="M50 50 L48.5 57 Q50 58.5 52 57" fill="none" stroke={colors.skinShade} strokeWidth="1.2" strokeLinecap="round" />
    {beardStyle > 0 ? beard(beardStyle, colors.hair) : null}
    <Path d="M43 63 Q50 68 57 63" fill="none" stroke={female ? details.femaleLip : details.maleLip} strokeWidth="1.8" strokeLinecap="round" />
    <Path d="M45 64 Q50 66 55 64" fill="none" stroke={details.lipHighlight} strokeWidth="0.8" strokeLinecap="round" />
    {hasGlasses ? <><Circle cx="43" cy="49" r="5.7" fill="none" stroke={details.glasses} strokeWidth="1.25" /><Circle cx="58" cy="49" r="5.7" fill="none" stroke={details.glasses} strokeWidth="1.25" /><Path d="M48.7 49 H52.3" stroke={details.glasses} strokeWidth="1.1" /></> : null}
    {hasEarrings ? <><Circle cx="27.5" cy="57" r="1.7" fill={colors.accent} /><Circle cx="72.5" cy="57" r="1.7" fill={colors.accent} /></> : null}
    {hasBindi ? <Circle cx="50" cy="39" r="1.3" fill={themeColors.primary} /> : null}
    <Path d="M34 83 Q50 92 66 83" fill="none" stroke={colors.clothingShade} strokeWidth="1.5" opacity="0.6" />
    {avatar.index % 3 === 0 ? <Path d="M79 10 L80.4 13.6 L84 15 L80.4 16.4 L79 20 L77.6 16.4 L74 15 L77.6 13.6Z" fill={colors.accent} opacity="0.85" /> : null}
  </Svg>;
}

function paletteFor(avatar: AvatarIllustration) {
  const seed = avatar.index - 1 + (avatar.category === "FEMALE" ? 0 : avatar.category === "MALE" ? 7 : 13);
  const skin = skins[(seed * 3 + 2) % skins.length];
  const clothing = clothes[(seed * 5 + 1) % clothes.length];
  return {
    background: backgrounds[(seed * 2 + 1) % backgrounds.length],
    backgroundEnd: backgrounds[(seed * 2 + 3) % backgrounds.length],
    skin,
    skinShade: shade(skin, -20),
    hair: hairs[(seed * 3 + 2) % hairs.length],
    clothing,
    clothingShade: shade(clothing, -25),
    accent: accents[seed % accents.length],
  };
}

function shade(hex: string, amount: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => Math.max(0, Math.min(255, ((value >> shift) & 255) + amount)));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function hairBackPath(avatar: AvatarIllustration, style: number, hair: string) {
  const female = avatar.category === "FEMALE";
  if (female) {
    if (style === 1) return <Path d="M28 53 C23 31 30 17 49 16 C69 15 77 30 72 55 L68 74 Q61 80 57 72 L57 55 L42 55 L41 74 Q34 80 28 72Z" fill={hair} />;
    if (style === 2) return <><Path d="M25 49 C20 26 35 14 50 15 C69 14 80 29 75 51 L73 79 L64 87 L60 63 L40 64 L35 88 L26 79Z" fill={hair} />{[[28,32],[34,23],[44,17],[57,17],[68,23],[75,34],[26,43],[73,45]].map(([cx, cy], i) => <Circle key={i} cx={cx} cy={cy} r="6" fill={hair} />)}</>;
    if (style === 3) return <><Path d="M26 51 C22 27 34 15 51 16 C68 16 77 29 73 52 L67 74 L61 72 L62 47 L38 47 L37 73 L29 75Z" fill={hair} /><Path d="M66 34 C84 34 84 51 77 60 C74 64 71 66 69 70 L64 64 C69 57 70 49 66 44Z" fill={hair} /></>;
    if (style === 4) return <Path d="M25 50 C20 28 33 16 50 16 C69 16 79 31 73 54 C70 68 64 79 60 89 L55 88 C62 70 62 54 57 43 C53 53 43 57 33 58 L32 87 L27 86Z" fill={hair} />;
    return <Path d="M24 50 C19 29 32 14 51 15 C73 15 80 32 74 55 L69 88 Q63 96 58 88 L61 58 L39 57 L38 88 Q32 96 27 88Z" fill={hair} />;
  }
  if (style === 4) return <Ellipse cx="50" cy="39" rx="22" ry="22" fill={hair} />;
  if (style === 5) return <Path d="M29 42 C24 23 35 15 51 16 C69 16 76 27 72 43 Q65 35 61 32 Q50 39 29 42Z" fill={hair} />;
  if (style === 2) return <><Path d="M27 45 C23 24 34 15 51 16 C68 16 77 26 73 45 L68 59 L32 59Z" fill={hair} />{[31,39,48,57,66,72].map((cx, i) => <Circle key={i} cx={cx} cy={24 + (i % 2) * 2} r="5" fill={hair} />)}</>;
  return <Path d="M28 43 C23 23 35 15 52 16 C68 16 77 27 72 44 Q64 36 62 29 Q51 39 30 40Z" fill={hair} />;
}

function hairFrontDetail(avatar: AvatarIllustration, style: number, hair: string, female: boolean) {
  if (avatar.category === "NEUTRAL") return <Path d="M31 40 C30 26 39 19 51 19 C63 19 69 27 68 39 Q59 32 56 28 Q48 36 31 40Z" fill={hair} />;
  if (female && style === 3) return <Path d="M31 40 C31 26 40 18 51 19 C64 19 69 27 68 40 Q60 34 58 29 C51 37 44 40 31 40Z" fill={hair} />;
  if (female && style === 4) return <Path d="M30 40 C29 24 40 18 51 19 C65 19 70 28 69 42 C62 38 58 33 55 28 C48 36 40 40 30 40Z" fill={hair} />;
  return <Path d="M30 41 C28 25 38 18 51 18 C65 18 71 27 69 41 Q62 34 59 29 Q49 37 30 41Z" fill={hair} />;
}

function beard(style: number, hair: string) {
  if (style === 1) return <Path d="M34 57 Q38 67 50 68 Q62 67 66 57 L63 68 Q58 75 50 76 Q42 75 37 68Z" fill={hair} />;
  if (style === 2) return <><Path d="M35 58 Q39 66 50 65 Q61 66 65 58 L62 66 Q57 70 50 70 Q43 70 38 66Z" fill={hair} /><Path d="M42 62 Q50 65 58 62" fill="none" stroke={hair} strokeWidth="3" strokeLinecap="round" /></>;
  if (style === 3) return <Path d="M35 58 Q39 66 50 66 Q61 66 65 58 L63 69 Q58 78 50 79 Q42 78 37 69Z" fill={hair} />;
  if (style === 4) return <Path d="M37 60 Q42 64 50 64 Q58 64 63 60 L61 67 Q56 71 50 71 Q44 71 39 67Z" fill={hair} />;
  return null;
}
