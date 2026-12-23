export const PROFILE_ROUTE_BY_ACTION = {
  editProfile: "edit-profile",
  profilePhoto: "photo",
  chooseAvatar: "avatar-selection",
  demoWallet: "wallet",
  creatorHost: "host",
  gender: "gender-settings",
  showMe: "discovery-settings",
  languages: "language-settings",
  location: "location-settings",
  interests: "interest-settings",
  callAvailability: "call-settings",
  privacySafety: "privacy",
  accountSettings: "settings",
} as const;

export type ProfileAction = keyof typeof PROFILE_ROUTE_BY_ACTION;
export type ProfileRoute = (typeof PROFILE_ROUTE_BY_ACTION)[ProfileAction];

export const PROFILE_CHILD_ROUTES = [
  "edit-profile", "photo", "gender-settings", "discovery-settings", "language-settings",
  "location-settings", "interest-settings", "call-settings", "avatar-selection", "wallet", "host", "privacy",
  "settings", "notifications", "blocked",
] as const;

export function routeForProfileAction(action: ProfileAction): ProfileRoute {
  return PROFILE_ROUTE_BY_ACTION[action];
}
