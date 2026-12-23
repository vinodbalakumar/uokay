import type { DeviceLocationEstimate, LocationSource } from "@uokay/contracts";

/** ISO 3166-1 alpha-2, including assigned territories; excludes pseudo-regions, e.g. ZZ/EU. */
const countries = new Set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" "));
export function normalizedIsoCountry(value: unknown): string | null {
  if (typeof value !== "string" || !/^[A-Za-z]{2}$/.test(value)) return null;
  const code = value.toUpperCase();
  return countries.has(code) ? code : null;
}

export type LocationFields = {
  locationCity: string | null;
  locationState: string | null;
  locationCountry: string | null;
  locationCountryCode: string | null;
  locationSource: LocationSource | null;
  locationIsApproximate?: boolean | null;
};

type DetectedLocation = LocationFields & { locationSource: "DEVICE_GPS" | "DEVICE_REGION"; locationIsApproximate: true };

/** Device locality assertions are descriptive, not proof of identity, presence or proximity. */
export function normalizeDeviceLocation(input: DeviceLocationEstimate): DetectedLocation | null {
  if (!input || !["DEVICE_GPS", "DEVICE_REGION"].includes(input.source) || Object.keys(input).some(key => !["source", "city", "state", "countryCode"].includes(key))) return null;
  const code = normalizedIsoCountry(input.countryCode);
  if (!code) return null;
  // Do not accept a state/city on the locale/timezone-only estimate.
  if (input.source === "DEVICE_REGION" && (input.city != null || input.state != null)) return null;
  const city = cleanLocality(input.city);
  const state = cleanLocality(input.state);
  if ((input.city != null && !city) || (input.state != null && !state)) return null;
  const country = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }).of(code);
  if (!country || country === code) return null;
  return {
    locationCity: city,
    locationState: state,
    locationCountry: country,
    locationCountryCode: code,
    locationSource: input.source,
    locationIsApproximate: true,
  };
}

function cleanLocality(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const clean = value.normalize("NFC").replace(/\s+/g, " ").trim();
  // Place labels only; no numeric coordinates, URLs, addresses with separators or control characters.
  if (!clean || clean.length > 150 || !/\p{L}/u.test(clean) || !/^[\p{L}\p{M}\p{N} .’'()-]+$/u.test(clean)) return null;
  return clean;
}

export function automaticLocationSource(fields: LocationFields): Exclude<LocationSource, "MANUAL"> | null {
  if (!fields.locationCity && !fields.locationState && !fields.locationCountry) return null;
  if (fields.locationSource === "DEVICE_GPS" || fields.locationSource === "IP_GEOLOCATION" || fields.locationSource === "DEVICE_REGION") return fields.locationSource;
  // Existing pre-fallback rows could retain an old IP result with MANUAL/null
  // provenance when opt-out was saved. Recover only the explicitly approximate legacy value.
  return fields.locationIsApproximate === true ? "IP_GEOLOCATION" : null;
}

function rank(fields: LocationFields): number {
  const source = automaticLocationSource(fields);
  if (!source) return 0;
  if (source === "DEVICE_REGION") return fields.locationCountry ? 1 : 0;
  const precision = fields.locationCity ? 3 : fields.locationState ? 2 : fields.locationCountry ? 1 : 0;
  return precision > 0 ? precision * 10 + (source === "DEVICE_GPS" ? 2 : 1) : 0;
}

/** Do not replace an existing city/state or a trusted result with a weaker estimate. */
export function canReplaceDetectedLocation(existing: LocationFields, candidate: LocationFields): boolean {
  const next = rank(candidate);
  return next > 0 && next >= rank(existing);
}

export function detectedLocationLabel(fields: LocationFields): string | null {
  const source = automaticLocationSource(fields);
  if (!source) return null;
  const parts = (source === "DEVICE_REGION" ? [fields.locationCountry] : [fields.locationCity, fields.locationState, fields.locationCountry])
    .map(part => part?.trim()).filter((part): part is string => Boolean(part));
  const label = [...new Map(parts.map(part => [part.toLocaleLowerCase(), part])).values()].join(", ");
  if (!label) return null;
  return source === "DEVICE_REGION" ? "Estimated country: " + label : "Approx. " + label;
}

