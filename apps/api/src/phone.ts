import { BadRequestException } from "@nestjs/common";
import { parsePhoneNumberFromString } from "libphonenumber-js";

const PHONE_VERIFICATION_REGIONS = new Set(["IN", "US"]);

export function isSupportedPhoneVerificationRegion(regionCode: string | undefined): boolean {
  return Boolean(regionCode && PHONE_VERIFICATION_REGIONS.has(regionCode.toUpperCase()));
}

export function normalizeCountryCode(countryCode: string): string {
  return countryCode.startsWith("+") ? countryCode : `+${countryCode}`;
}

export function normalizePhone(countryCode: string, phoneNumber: string): string {
  const normalizedCountryCode = normalizeCountryCode(countryCode);
  const input = phoneNumber.trim();
  const candidate = input.startsWith("+") ? input : `${normalizedCountryCode}${input}`;
  const parsed = parsePhoneNumberFromString(candidate);
  if (!parsed?.isValid() || !isSupportedPhoneVerificationRegion(parsed.country)
    || `+${parsed.countryCallingCode}` !== normalizedCountryCode) {
    throw new BadRequestException({ code: "PHONE_INVALID", message: "Enter a valid phone number for the selected country." });
  }
  return parsed.number;
}
