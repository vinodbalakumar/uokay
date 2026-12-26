const primary = "#EC008C";
const primaryButton = "#C60076";
const primaryPressed = "#AD0068";
const secondary = "#1683FF";
const secondaryPressed = "#0065D6";
const accent = "#A855F7";
const background = "#FFFCFA";
const textPrimary = "#111B35";
const textSecondary = "#64748B";
const textMuted = "#64748B";
const pinkSurface = "#FCE5F1";
const blueSurface = "#E6F0FF";
const lavenderSurface = "#F1EBFC";
const border = "#EEEAF3";
const inputBorder = "#E2E8F0";
const pinkBorder = "#F5C4DD";
const blueBorder = "#C6DCFF";
const pinkBorderSoft = "#F6D5E7";
const pinkSurfaceSoft = "#FFF7FB";
const success = "#16A34A";
const warning = "#F59E0B";
const error = "#DC2626";
const white = "#FFFFFF";

export const colors = {
  primary,
  primaryButton,
  primaryPressed,
  primaryDisabled: "#E895C0",
  secondary,
  secondaryPressed,
  accent,
  background,
  splashBackground: "#080B20",
  textPrimary,
  textSecondary,
  textMuted,
  pinkSurface,
  blueSurface,
  lavenderSurface,
  callButtonAudioBorder: "#F5C4DD",
  callButtonVideoBorder: "#C6DCFF",
  callStageBadgeBorder: "#F6D5E7",
  callHeroHaloBorder: "#F4C9DE",
  callHeroHaloSurface: "#FFF7FB",
  callCancelSurface: "#FFF7F7",
  // Original editorial room artwork and hero palette.
  roomFeature: {
    flirtHero: "#28182D",
    flirtGradientEnd: "#9C235B",
    flirtPeach: "#FFD9D1",
    flirtRose: "#ED79A8",
    flirtBubbleBorder: "#FFF1EB",
    flirtAudioStroke: "#84244E",
    flirtBubbleShadow: "#16162C",
    flirtBubbleSurface: "#FDF6F8",
    flirtHeroSubtitle: "#F6DCEB",
    spotlightIndigo: "#343A89",
    spotlightBlue: "#6AA9F6",
    spotlightBeam: "#B9D7FF",
    spotlightStage: "#0A142B",
    spotlightMicStand: "#FDF6E3",
    goldHighlight: "#F5D391",
  },
  connectRoomStage: {
    indigo: "#26336D",
    navy: "#14234D",
    pink: "#B64683",
    rose: "#FFD1E7",
    ice: "#C9DFFF",
    border: "#849BD2",
    panel: "#334776",
  },
  radioStage: {
    cafe: "#2E2028",
    cafeWarm: "#53353D",
    cafeGold: "#F2CB98",
    cafeRose: "#DE9BAF",
    cafeSeat: "#49343D",
    cafeOutline: "#89616C",
    secondaryText: "#D7E1F2",
    badgeSurface: white + "17",
    statusSurface: white + "19",
    avatarBorder: white + "80",
    divider: white + "23",
  },
  divider: "#E9E5EF",
  chevron: textMuted,
  brandGradient: [primary, accent, secondary] as const,
  border,
  inputBorder,
  pinkBorder,
  blueBorder,
  pinkBorderSoft,
  pinkSurfaceSoft,
  inputFocused: primary,
  connectProfileCardSurface: white + "F0",
  errorSurface: "#FEF2F2",
  errorBorder: "#FECACA",
  successSurface: "#F0FDF4",
  scrim: textPrimary + "80",
  white,
  surface: white,
  success,
  warning,
  error,
  qaTestError: "#A12237",
  coins: "#F5B82E",
  coinText: "#7A4B00",
  ucoinMark: {
    rim: "#A46616",
    rimGold: "#E3A52C",
    face: "#F8CB5D",
    innerRing: "#B47B23",
    highlight: "#FFF1B6",
    glyph: textPrimary,
  },
  busySurface: "#FEF3C7",
  offlineSurface: "#F1F5F9",
  offlineStatus: "#94A3B8",
  presenceOnline: "#16A34A",
  presenceAway: "#CA8A04",
  presenceBusy: "#C4314B",
  presenceDoNotDisturb: "#8E1C25",
  presenceOffline: "#94A3B8",
  presenceUnknown: "#64748B",
  spinSegmentRose: "#F7A4D0",
  spinSegmentLavender: "#E7D9FA",
  spinSegmentPink: "#FCE8F4",
  spinSegmentBlue: "#D9E9FF",
  spinSegmentLilac: "#F2DFF4",
  spinSegmentBlush: "#FDEBF5",
  spinGoldHighlight: "#FFF4B8",
  spinGold: "#D99B31",
  spinGoldLight: "#FFF1A1",
  spinGoldDark: "#B8731C",
  spinGoldRim: "#F7D975",
  spinGoldPointerOuter: "#E7C15C",
  spinGoldPointer: "#F8D878",
  spinBulbHighlight: "#FFF6C7",
  spinBulbGold: "#E3B348",
  spinLabel: textPrimary,
  spinAdUnavailableSurface: "#F4F8FF",
  spinPurchaseUnavailableBorder: "#F5E4B5",
  spinPurchaseUnavailableSurface: "#FFFAEE",
  spinWheelArtwork: {
    segments: ["#F9DCE9", "#EAE1F7", "#FFF8FC", "#DDEAFF", "#F0E4FA", "#F9E8E2"] as const,
    rimLight: "#FFF5CA",
    rimBronze: "#BE8533",
    rimHighlight: "#FFEBA4",
    rimGold: "#C48A2E",
    rimDark: "#895A19",
    coinLight: "#FFED9C",
    coinGold: "#EFB647",
    coinDark: "#A66A20",
    coinStroke: "#B67824",
    coinInnerStroke: "#FFF2B1",
    coinLabel: "#8C551A",
    segmentLabel: "#221B38",
    rimOutline: "#FFF0B2",
    bulbBright: "#FFFCE1",
    bulbWarm: "#FFE9A1",
    bulbStroke: "#C98B35",
    wheelShadow: "#986A36",
    pointerOuter: "#92581C",
    pointerInner: "#FFDA7A",
    hubRose: "#F7DCEA",
  },
  spinWinScreen: {
    accentGold: "#A96C22",
    playBlue: "#2775E6",
    noWinLavender: "#D8C5EE",
    celebrationGold: "#FFDB83",
    celebrationPink: "#F04491",
    celebrationBlue: "#4776FF",
    celebrationLavender: "#EAE3F5",
    balanceGold: "#F9D98B",
    cardDetailText: "#625F76",
    titleInk: "#10121F",
    summaryBorder: "#EDE5F0",
    summaryDivider: "#EEE4EE",
    summaryInk: "#28172E",
    readyBorder: "#F3C8DC",
    primaryAction: "#DE167A",
    primaryActionShadow: "#C50C6A",
    adBorder: "#CFDFFF",
    adSurface: "#EDF4FF",
    adProgressText: "#315CA6",
    adProgressTrack: "#D7E5FF",
    rulesBorder: "#EEE3EE",
    modalScrim: "rgba(16,18,31,.70)",
    modalSurface: "#291741",
    modalBorder: "#72538B",
    modalShadow: "#17102A",
    resultTitle: "#F9F7FC",
    resultBody: "#DED1EB",
    resultBalanceBorder: "#765791",
    resultBalanceSurface: "#3D2859",
    resultBalanceText: "#E8DAF7",
  },
};

export const roomCategorySurfaces = {
  connect: "#F2E5FF",
  friends: "#FCE3F0",
  celebrity: "#FFF1D8",
  radio: "#EFE4FF",
  watch: "#FFF0E0",
  business: "#E4F1FF",
  flirt: "#FCE5F1",
} as const;

export const avatarPalettes = {
  backgrounds: ["#FCE4F2", "#E8E5FF", "#DDF2F2", "#FFF0D9", "#E3EEFF", "#F5E5DC", "#E7F3E2"],
  skins: ["#F5C8A5", "#E7B28E", "#D79B76", "#C78362", "#A9684D", "#F0B995", "#8E563F", "#DCA581"],
  hairs: ["#241815", "#37231D", "#503026", "#17191E", "#62402E", "#2F2029", "#79533A", "#422A24"],
  clothes: ["#EC008C", "#1683FF", "#7B4CE2", "#E56B49", "#187D78", "#D5A137", "#BE527C", "#35446B", "#49A19A"],
  accents: ["#F6C84B", "#EC78A7", "#52A8E8", "#93C86E", "#D78956"],
  details: {
    white: "#FFFFFF",
    pupil: "#27202A",
    femaleLip: "#A94F58",
    maleLip: "#8B4F4A",
    lipHighlight: "#FFF5EE",
    glasses: "#363D50",
  },
} as const;

export const typography = {
  family: "System",
  heroTitle: { fontSize: 28, lineHeight: 35, fontWeight: "700" as const },
  sectionLabel: { fontSize: 12, lineHeight: 18, fontWeight: "600" as const, letterSpacing: 1 },
  fieldLabel: { fontSize: 15, lineHeight: 21, fontWeight: "600" as const },
  inputText: { fontSize: 16, lineHeight: 22, fontWeight: "400" as const },
  sectionTitle: { fontSize: 22, lineHeight: 28, fontWeight: "700" as const },
  cardTitle: { fontSize: 17, lineHeight: 23, fontWeight: "600" as const },
  body: { fontSize: 15, lineHeight: 23, fontWeight: "400" as const },
  supportingText: { fontSize: 14, lineHeight: 21, fontWeight: "400" as const },
  button: { fontSize: 17, lineHeight: 23, fontWeight: "600" as const },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: "500" as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600" as const },
  size: { caption: 11, small: 12, body: 14, bodyLarge: 16, title: 20, heading: 24, display: 32 },
  weight: { regular: "400", medium: "500", semibold: "600", bold: "700", heavy: "800" },
};

export const spacing = { xsmall: 4, small: 8, medium: 12, large: 16, xlarge: 24, xxlarge: 32 };
export const radius = { small: 12, card: 22, large: 30, pill: 999 };
export const sizes = { icon: { small: 16, medium: 20, large: 24 }, touchTarget: 48, button: { minHeight: 48 }, avatar: { small: 36, medium: 48, large: 72 } };
export const shadows = {
  card: { shadowColor: colors.textPrimary, shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
};
export const gradients = {
  brand: colors.brandGradient,
  audio: [primaryButton, primary],
  video: [secondary, secondaryPressed],
};
export const inputs = { minHeight: 52, borderRadius: 14, borderWidth: 1, background: colors.surface, text: colors.textPrimary, placeholder: colors.textMuted, border: colors.inputBorder };
export const modals = { borderRadius: 24, padding: spacing.large, scrim: colors.scrim, background: colors.white };
export const navigation = { barHeight: 70, selectedBackground: colors.primary, selectedText: colors.white, idleText: colors.textSecondary, selectedRadius: 14 };
export const breakpoints = { compact: 360, phone: 430, tablet: 768, largeTablet: 1024 };

export const theme = { colors, typography, spacing, radius, sizes, shadows, gradients, inputs, modals, navigation, breakpoints };
