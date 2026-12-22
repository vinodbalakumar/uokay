import { describe, expect, it } from "@jest/globals";
import { IpGeolocationService, mapCityRecord } from "./ip-geolocation.service.js";

describe("MaxMind city record mapping", () => {
  it("maps the DB-IP City Lite MMDB schema to city and country without using coordinates", () => {
    expect(mapCityRecord({
      city: { names: { en: "Mountain View" } },
      subdivisions: [{ names: { en: "California" } }],
      country: { names: { en: "United States" }, iso_code: "US" },
      location: { latitude: 37.4229, longitude: -122.085 },
    } as never)).toEqual({ city: "Mountain View", state: "California", country: "United States", countryCode: "US" });
  });

  it("maps only approximate locality fields and sanitizes invalid country codes", () => {
    expect(mapCityRecord({
      city: { names: { en: "  Hyderabad  " } },
      subdivisions: [{ names: { en: "Telangana" } }],
      country: { names: { en: "India" }, iso_code: "IN" },
    } as never)).toEqual({ city: "Hyderabad", state: "Telangana", country: "India", countryCode: "IN" });
    expect(mapCityRecord({ country: { names: { en: "United States" }, iso_code: "USA" } } as never))
      .toEqual({ city: null, state: null, country: "United States", countryCode: null });
  });

  it("uses registered country as a fallback and ignores empty or missing records", () => {
    expect(mapCityRecord({ registered_country: { names: { en: "India" }, iso_code: "IN" } } as never))
      .toEqual({ city: null, state: null, country: "India", countryCode: "IN" });
    expect(mapCityRecord(null)).toBeNull();
    expect(mapCityRecord({ city: { names: {} }, subdivisions: [] } as never)).toBeNull();
  });
});

const dbipSmoke = process.env.UOKAY_DBIP_QA_TEST === "1" ? it : it.skip;

dbipSmoke("opt-in-only local DB-IP QA resolves a public test IP and keeps manual settings", async () => {
  let profile = { autoLocationEnabled: false, locationSource: null as string | null, locationName: null as string | null };
  const writes: Array<{ data: Record<string, unknown> }> = [];
  const storage = {
    user: {
      findUnique: async () => profile,
      updateMany: async (write: { data: Record<string, unknown> }) => { writes.push(write); return { count: 1 }; },
    },
  };
  const service = new IpGeolocationService({ ...storage, $transaction: async (operation: (tx: typeof storage & { $executeRaw: () => Promise<number> }) => Promise<unknown>) => operation({ ...storage, $executeRaw: async () => 0 }) } as never);
  await service.onModuleInit();
  await service.refreshForUser("synthetic-no-opt-in", "8.8.8.8");
  expect(writes).toHaveLength(0);
  profile = { autoLocationEnabled: false, locationSource: "MANUAL", locationName: "Manual QA City" };
  await service.refreshForUser("synthetic-manual", "8.8.8.8");
  expect(writes).toHaveLength(0);
  profile = { autoLocationEnabled: true, locationSource: null, locationName: null };
  await service.refreshForUser("synthetic-opt-in", "8.8.8.8");
  expect(writes).toHaveLength(1);
  const [write] = writes;
  if (!write) throw new Error("Expected one synthetic location write.");
  expect(write.data).toMatchObject({
    locationCity: expect.any(String),
    locationCountryCode: "US",
    locationSource: "IP_GEOLOCATION",
    locationIsApproximate: true,
  });
  expect(JSON.stringify(writes)).not.toContain("8.8.8.8");
});
it("login records consented coarse location on repeated success without publishing or retaining addresses", async () => {
  const { configuration } = await import("./config.js");
  const optIn = { autoLocationEnabled: true, locationName: null, locationSource: null, showLocation: false };
  let profile = { ...optIn, locationName: null as string | null, locationSource: null as string | null };
  const writes: Array<{ data: Record<string, unknown> }> = [];
  const prisma = { user: { findUnique: async () => profile, updateMany: async (write: {data: Record<string, unknown>}) => { writes.push(write); return {count: 1}; } } };
  const service = new IpGeolocationService({ ...prisma, $transaction: async (operation: (tx: typeof prisma & { $executeRaw: () => Promise<number> }) => Promise<unknown>) => operation({ ...prisma, $executeRaw: async () => 0 }) } as never);
  let lookups = 0;
  const install = (result: unknown) => { Object.assign(service, { reader: { get: () => { lookups++; return result; } } }); };
  const record = { city: { names: { en: "Synthetic City" } }, country: { names: { en: "Synthetic Country" }, iso_code: "US" }, location: { latitude: 47.61, longitude: -122.33 } };
  install(record);
  const enabled = configuration.ipGeolocationEnabled;
  configuration.ipGeolocationEnabled = true;
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  try {
    for (const ip of ["not-an-ip", "10.10.10.10", "127.0.0.1"]) service.detectForLoginProfile("invalid", ip);
    await flush();
    expect(lookups).toBe(0);
    profile = { ...optIn, autoLocationEnabled: false };
    service.detectForLoginProfile("opted-out-during-lookup", "8.8.8.8");
    await flush();
    expect(writes).toHaveLength(0);
    expect(lookups).toBe(0);
    profile = { ...optIn, autoLocationEnabled: false, locationName: "Manual QA", locationSource: "MANUAL" };
    service.detectForLoginProfile("manual", "8.8.8.8");
    await flush();
    expect(writes).toHaveLength(0);
    expect(lookups).toBe(0);
    profile = { ...optIn, locationName: "Manual QA", locationSource: "MANUAL" };
    service.detectForLoginProfile("opted-in", "8.8.8.8");
    await flush();
    service.detectForLoginProfile("opted-in", "8.8.8.8");
    await flush();
    expect(writes).toHaveLength(2);
    expect(lookups).toBe(1);
    expect(writes[0]?.data).toMatchObject({ locationCity: "Synthetic City", locationCountry: "Synthetic Country", locationSource: "IP_GEOLOCATION", locationIsApproximate: true });
    expect(JSON.stringify(writes)).not.toMatch(/showLocation|latitude|longitude|8\.8\.8\.8/);
    install(null);
    service.detectForLoginProfile("no-result", "1.1.1.1");
    await flush();
    expect(writes).toHaveLength(2);
  } finally { configuration.ipGeolocationEnabled = enabled; }
});
