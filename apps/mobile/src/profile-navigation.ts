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
} as const;

export type ProfileAction = keyof typeof PROFILE_ROUTE_BY_ACTION;
export type ProfileRoute = (typeof PROFILE_ROUTE_BY_ACTION)[ProfileAction];

export const PROFILE_CHILD_ROUTES = [
  "edit-profile", "photo", "gender-settings", "discovery-settings", "language-settings",
  "location-settings", "interest-settings", "call-settings", "avatar-selection", "wallet", "host", "privacy",
  "settings", "notifications", "blocked", "help", "release-notes", "following", "followers",
] as const;

export function routeForProfileAction(action: ProfileAction): ProfileRoute {
  return PROFILE_ROUTE_BY_ACTION[action];
}

/** Canonical account navigation is independent of the public Welcome/About flow. */
export function accountChildBack(screen:string):"settings"|"privacy"|null{
 if(screen==="blocked")return "privacy";
 if(["privacy","help","notifications","release-notes"].includes(screen))return "settings";
 return null;
}
export const SUPPORT_PORTAL_URLS={help:"https://vinodbalakumar.com/help",contact:"https://vinodbalakumar.com/contact"} as const;
