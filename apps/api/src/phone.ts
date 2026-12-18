import { BadRequestException } from "@nestjs/common";
import { parsePhoneNumberFromString } from "libphonenumber-js";

export function normalizeCountryCode(countryCode: string): string {
  return countryCode.startsWith("+") ? countryCode : `+${countryCode}`;
}

export function normalizePhone(countryCode: string, phoneNumber: string): string {
  const normalizedCountryCode = normalizeCountryCode(countryCode);
  const input = phoneNumber.trim();
  const candidate = input.startsWith("+") ? input : `${normalizedCountryCode}${input}`;
  const parsed = parsePhoneNumberFromString(candidate);
  if (!parsed?.isValid() || `+${parsed.countryCallingCode}` !== normalizedCountryCode) {
    throw new BadRequestException({ code: "PHONE_INVALID", message: "Enter a valid phone number for the selected country." });
  }
  return parsed.number;
}
