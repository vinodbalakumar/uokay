import { BadRequestException } from "@nestjs/common";

const MAX_FILTER_VALUES = 20;
const MAX_FILTER_LENGTH = 32;
export const MAX_DISCOVERY_PAGE_SIZE = 25;
export const MAX_DISCOVERY_OFFSET = 475;

export interface DiscoveryFilters {
  languages?: string[];
  topics?: string[];
}

export function parseDiscoveryLimit(raw?: string): number {
  if (raw === undefined) return MAX_DISCOVERY_PAGE_SIZE;
  if (!/^\d+$/.test(raw)) {
    throw new BadRequestException({ code: "DISCOVERY_LIMIT_INVALID", message: "Limit must be a positive integer." });
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new BadRequestException({ code: "DISCOVERY_LIMIT_INVALID", message: "Limit must be a positive integer." });
  }
  if (value > MAX_DISCOVERY_PAGE_SIZE) {
    throw new BadRequestException({ code: "DISCOVERY_LIMIT_INVALID", message: `Limit cannot exceed ${MAX_DISCOVERY_PAGE_SIZE}.` });
  }
  return value;
}

export function parseDiscoveryOffset(raw?: string): number {
  if (raw === undefined) return 0;
  if (!/^\d+$/.test(raw)) {
    throw new BadRequestException({ code: "DISCOVERY_OFFSET_INVALID", message: "Offset must be a non-negative integer." });
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_DISCOVERY_OFFSET) {
    throw new BadRequestException({ code: "DISCOVERY_OFFSET_INVALID", message: `Offset must be between 0 and ${MAX_DISCOVERY_OFFSET}.` });
  }
  return value;
}

export function parseDiscoveryFilters(query: {
  languages?: string | string[] | undefined;
  topics?: string | string[] | undefined;
}): DiscoveryFilters {
  return {
    ...(query.languages !== undefined ? { languages: parseValues("languages", query.languages) } : {}),
    ...(query.topics !== undefined ? { topics: parseValues("topics", query.topics) } : {}),
  };
}

function parseValues(name: "languages" | "topics", raw: string | string[]): string[] {
  const inputs = Array.isArray(raw) ? raw : [raw];
  if (inputs.some((input) => typeof input !== "string")) return invalid(name);
  const values = inputs.flatMap((input) => input.split(",")).map((value) => value.trim());
  if (values.length === 0 || values.length > MAX_FILTER_VALUES) return invalid(name);
  if (values.some((value) => value.length < 1 || value.length > MAX_FILTER_LENGTH || hasControlCharacter(value))) {
    return invalid(name);
  }
  return [...new Set(values)];
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

function invalid(name: "languages" | "topics"): never {
  throw new BadRequestException({
    code: "DISCOVERY_FILTER_INVALID",
    message: `Each ${name} filter must contain 1–${MAX_FILTER_VALUES} non-empty values of at most ${MAX_FILTER_LENGTH} characters.`,
  });
}
