import { calculateAge, parseDateOnly, assertAccountCanSignIn, publicCreatorCountryCode, toUserProfile } from "./users.js";
import { normalizePhone } from "./phone.js";

describe("age eligibility helpers", () => {
  it("accepts the adult on their 18th birthday and rejects the day before", () => {
    const today = new Date("2026-12-12T12:00:00.000Z");
    expect(calculateAge(new Date("2008-12-12T00:00:00.000Z"), today)).toBe(18);
    expect(calculateAge(new Date("2008-12-13T00:00:00.000Z"), today)).toBe(17);
  });

  it("parses calendar dates strictly and rejects impossible dates", () => {
    expect(parseDateOnly("2000-02-29")?.toISOString()).toBe("2000-02-29T00:00:00.000Z");
    expect(parseDateOnly("2001-02-29")).toBeNull();
    expect(parseDateOnly("2001-2-03")).toBeNull();
  });

  it("normalizes country code without exposing a number in profile helpers", () => {
    expect(normalizePhone("91", "9876543210")).toBe("+919876543210");
    expect(normalizePhone("+91", "9876543210")).toBe("+919876543210");
  });
});

describe("public profile age", () => {
  it("returns a calculated integer age without exposing date of birth", () => {
    const profile = toUserProfile({
      id: "user-1",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      nickname: "Member",
      avatarUrl: null,
      bio: null,
      languages: ["Hindi"],
      interests: [],
      lastSeenAt: new Date(),
      callAvailability: null,
      gender: "FEMALE",
      audioCallsEnabled: true,
      videoCallsEnabled: false,
      defaultAvatarId: null,
      defaultAvatar: null,
      initiatedCalls: [],
      receivedCalls: [],
    });

    expect(profile.age).toBe(calculateAge(new Date("1990-01-01T00:00:00.000Z")));
    expect(Number.isInteger(profile.age)).toBe(true);
    expect(profile.presence).toBe("AVAILABLE");
    expect(profile).not.toHaveProperty("dateOfBirth");
  });

  it("marks an active-call profile busy, a stale profile offline, and an incomplete snapshot unknown", () => {
    const base = {
      id: "user-2",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      nickname: "Member",
      avatarUrl: null,
      bio: null,
      languages: [],
      interests: [],
      lastSeenAt: new Date(),
      callAvailability: null,
      gender: null,
      audioCallsEnabled: false,
      videoCallsEnabled: false,
      defaultAvatarId: null,
      defaultAvatar: null,
    };
    const busy = toUserProfile({ ...base, initiatedCalls: [{ id: "call-1" }], receivedCalls: [] });
    const unknown = toUserProfile(base);
    const offline = toUserProfile({ ...base, lastSeenAt: null, initiatedCalls: [], receivedCalls: [] });

    expect(busy).toMatchObject({ presence: "BUSY", online: true, busyCallEstimate: null });
    expect(unknown).toMatchObject({ presence: "UNKNOWN", online: false });
    expect(offline).toMatchObject({ presence: "OFFLINE", online: false });
  });

  it("honors private/offline presence choices without marking them available", () => {
    const base = {
      id: "user-presence", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), nickname: "Member", avatarUrl: null,
      bio: null, languages: [], interests: [], lastSeenAt: new Date(), callAvailability: null, gender: null,
      audioCallsEnabled: true, videoCallsEnabled: true, defaultAvatarId: null, defaultAvatar: null,
      initiatedCalls: [], receivedCalls: [],
    };
    expect(toUserProfile({ ...base, presencePreference: "OFFLINE" })).toMatchObject({ presence: "OFFLINE", online: false });
    expect(toUserProfile({ ...base, presencePreference: "DO_NOT_DISTURB" })).toMatchObject({ presence: "DO_NOT_DISTURB", online: true });
    expect(toUserProfile({ ...base, presencePreference: "AWAY", presencePreferenceExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000) })).toMatchObject({ presence: "AWAY", online: false });
    expect(toUserProfile({ ...base, presencePreference: "AWAY", presencePreferenceStartsAt: new Date(Date.now() + 60_000), presencePreferenceExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000) })).toMatchObject({ presence: "AVAILABLE", online: true });
  });
});

describe("location privacy in public profiles", () => {
  const base = {
    id: "location-user", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), nickname: "Member", avatarUrl: null,
    bio: null, languages: [], interests: [], lastSeenAt: new Date(), callAvailability: null, gender: null,
    audioCallsEnabled: false, videoCallsEnabled: false, defaultAvatarId: null, defaultAvatar: null,
    initiatedCalls: [], receivedCalls: [], autoLocationEnabled: true, locationCity: "Synthetic City", locationState: "Synthetic State",
    locationCountry: "Synthetic Country", locationSource: "IP_GEOLOCATION" as const,
  };

  it("keeps detected location hidden unless the separate sharing control is enabled", () => {
    expect(toUserProfile(base)).toMatchObject({ locationName: null, showLocation: false });
    expect(toUserProfile({ ...base, showLocation: true })).toMatchObject({
      locationName: "Approx. Synthetic City, Synthetic State, Synthetic Country", showLocation: true,
    });
  });

  it("publishes only a consented automatic canonical country, never hidden or manually overridden location",()=>{
    const opted={...base,showLocation:true,locationCountryCode:"US",locationCountry:"United States"};
    expect(publicCreatorCountryCode(opted)).toBe("US");
    expect(publicCreatorCountryCode({...opted,showLocation:false})).toBeNull();
    expect(publicCreatorCountryCode({...opted,autoLocationEnabled:false})).toBeNull();
    expect(publicCreatorCountryCode({...opted,locationName:"Manual city"})).toBeNull();
    expect(publicCreatorCountryCode({...opted,locationCountryCode:"+1"})).toBeNull();
    expect(publicCreatorCountryCode({...opted,locationCountryCode:"ZZ"})).toBeNull();
    expect(publicCreatorCountryCode({...opted,locationCountry:null})).toBeNull();
  });

  it("shows only a user's manual label when they chose a manual location", () => {
    expect(toUserProfile({ ...base, showLocation: true, autoLocationEnabled: false, locationName: "My Manual City", locationSource: "MANUAL" }))
      .toMatchObject({ locationName: "My Manual City", showLocation: true });
  });

  it("keeps manual city authoritative even after device GPS and labels locale-only estimates", () => {
    expect(toUserProfile({ ...base, showLocation: true, locationName: "Chosen City", locationSource: "DEVICE_GPS" })).toMatchObject({ locationName: "Chosen City" });
    expect(toUserProfile({ ...base, showLocation: true, locationSource: "DEVICE_REGION", locationCity: null, locationState: null })).toMatchObject({ locationName: "Estimated country: Synthetic Country" });
    expect(toUserProfile({ ...base, showLocation: false, locationSource: "DEVICE_GPS" })).toMatchObject({ locationName: null });
  });

  it("does not expose a retained IP locality after opting out of automatic detection", () => {
    expect(toUserProfile({ ...base, showLocation: true, autoLocationEnabled: false })).toMatchObject({ locationName: null, showLocation: true });
    expect(toUserProfile({ ...base, showLocation: true, autoLocationEnabled: false, locationName: "Manual fallback" })).toMatchObject({ locationName: "Manual fallback" });
  });

  it("falls back to the manual label before an opted-in location can be detected, without exposing private fields", () => {
    const result = toUserProfile({ ...base, locationSource: null, locationCity: null, locationCountry: null, showLocation: true, locationName: "Manual fallback" });
    expect(result).toMatchObject({ locationName: "Manual fallback" });
    expect(result).not.toHaveProperty("locationCity");
    expect(result).not.toHaveProperty("locationState");
    expect(result).not.toHaveProperty("locationCountry");
  });
});

describe("account sign-in eligibility", () => {
  it("allows new and active accounts but rejects suspended and deletion-pending accounts", () => {
    expect(() => assertAccountCanSignIn(undefined)).not.toThrow();
    expect(() => assertAccountCanSignIn("ACTIVE")).not.toThrow();
    expect(() => assertAccountCanSignIn("SUSPENDED")).toThrow("This account is not available for sign-in.");
    expect(() => assertAccountCanSignIn("DELETION_PENDING")).toThrow("This account is not available for sign-in.");
  });
});
