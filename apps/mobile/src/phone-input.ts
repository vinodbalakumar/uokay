import { parsePhoneNumber, type CountryCode } from "libphonenumber-js";

const PHONE_VERIFICATION_REGIONS = new Set(["IN", "US"]);

export function isSupportedPhoneVerificationRegion(regionCode: string | undefined): boolean {
  return Boolean(regionCode && PHONE_VERIFICATION_REGIONS.has(regionCode.toUpperCase()));
}

export type ParsedMobileNumber = {
  e164: string;
  countryCode: string;
  nationalNumber: string;
  regionCode?: CountryCode;
};

export function parseMobileNumber(value: string, regionCode: string): ParsedMobileNumber | null {
  const input = value.trim();
  if (!input) return null;
  try {
    const parsed = input.startsWith("+")
      ? parsePhoneNumber(input)
      : parsePhoneNumber(input, regionCode.toUpperCase() as CountryCode);
    if (!parsed?.isValid()) return null;
    return {
      e164: parsed.number,
      countryCode: `+${parsed.countryCallingCode}`,
      nationalNumber: parsed.nationalNumber,
      regionCode: parsed.country,
    };
  } catch {
    return null;
  }
}

export function sanitizePhoneInput(value: string): string {
  return value.replace(/[^\d+().\-\s]/g, "").replace(/(?!^)\+/g, "").slice(0, 24);
}
