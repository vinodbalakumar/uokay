export type CreatorHostFormField = "displayName" | "introduction" | "plannedRoomTitle" | "plannedRoomPurpose" | "languageId" | "interestIds";
export type CreatorHostFormErrors = Partial<Record<CreatorHostFormField, string>>;

export type CreatorHostFormDraft = {
  displayName: string;
  introduction: string;
  plannedRoomTitle: string;
  plannedRoomPurpose: string;
  languageId: string;
  languageIds: readonly string[];
  interestIds: readonly string[];
  availableInterestIds: readonly string[];
};

const characterCount = (value: string) => Array.from(value.trim()).length;

/** Client guidance mirrors server limits; the server remains authoritative for uniqueness and catalog eligibility. */
export function validateCreatorHostDraft(draft: CreatorHostFormDraft): CreatorHostFormErrors {
  const errors: CreatorHostFormErrors = {};
  const nameLength = characterCount(draft.displayName);
  const introductionLength = characterCount(draft.introduction);
  const titleLength = characterCount(draft.plannedRoomTitle);
  const purposeLength = characterCount(draft.plannedRoomPurpose);

  if (nameLength < 2 || nameLength > 80) errors.displayName = "Host name must be 2 to 80 characters.";
  if (introductionLength < 20 || introductionLength > 500) errors.introduction = "Introduction must be 20 to 500 characters.";
  if (titleLength < 3 || titleLength > 100) errors.plannedRoomTitle = "Room title must be 3 to 100 characters.";
  if (purposeLength < 10 || purposeLength > 500) errors.plannedRoomPurpose = "Purpose must be 10 to 500 characters.";
  if (!draft.languageIds.includes(draft.languageId)) errors.languageId = "Choose a supported language.";

  const uniqueInterestIds = new Set(draft.interestIds);
  if (uniqueInterestIds.size < 1 || uniqueInterestIds.size > 5 || uniqueInterestIds.size !== draft.interestIds.length || draft.interestIds.some(id => !draft.availableInterestIds.includes(id))) {
    errors.interestIds = "Choose 1 to 5 available interests.";
  }
  return errors;
}

export function creatorHostDraftReady(draft: CreatorHostFormDraft): boolean {
  return Object.keys(validateCreatorHostDraft(draft)).length === 0;
}
