import { ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, Matches } from "class-validator";
import { CALL_FEEDBACK_TAGS, type CallFeedbackTag } from "@uokay/contracts";

export class OtpRequestDto {
  @IsString() @Matches(/^\+?[1-9]\d{0,2}$/)
  countryCode!: string;

  // New clients submit the complete international number (E.164). The backend
  // also accepts legacy national-only values paired with the country code.
  @IsString() @Matches(/^\+?[1-9]\d{6,14}$/)
  phoneNumber!: string;
}

export class OtpVerifyDto extends OtpRequestDto {
  @IsString() @Matches(/^(?:\d{6}|[A-Za-z0-9_-]{43})$/)
  code!: string;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth?: string;

  @IsBoolean() @Equals(true)
  ageConfirmed!: true;

  @IsBoolean() @Equals(true)
  termsAccepted!: true;

  @IsBoolean() @Equals(true)
  privacyAccepted!: true;
}

export class RefreshDto {
  @IsString() @Length(40, 100)
  refreshToken!: string;
}

export class ConfirmSessionSwitchDto {
  @IsString() @Length(32, 128)
  confirmationToken!: string;
}

export class UpdateProfileDto {
  @IsOptional() @IsString() @Length(2, 120)
  fullName?: string;

  @IsOptional() @IsString() @Length(0, 32)
  nickname?: string;

  @IsOptional() @IsString() @Length(0, 80_000)
  avatarUrl?: string | null;

  @IsOptional() @IsString() @Length(0, 240)
  bio?: string | null;

  @IsOptional() @IsArray() @IsString({ each: true }) @Length(1, 32, { each: true })
  languages?: string[];

  @IsOptional() @IsString() @Length(0, 120)
  locationName?: string | null;

  @IsOptional() @IsString() @Length(0, 120)
  manualLocationName?: string | null;

  @IsOptional() @IsBoolean()
  autoLocationEnabled?: boolean;

  @IsOptional() @IsBoolean()
  showLocation?: boolean;

  @IsOptional() @IsArray() @IsString({ each: true }) @Length(1, 32, { each: true })
  interests?: string[];

  @IsOptional() @IsIn(["AUDIO", "VIDEO", null])
  callAvailability?: "AUDIO" | "VIDEO" | null;

  @IsOptional() @IsIn(["MALE", "FEMALE", "OTHER"])
  gender?: "MALE" | "FEMALE" | "OTHER";

  @IsOptional() @IsIn(["WOMEN", "MEN", "EVERYONE", null])
  discoveryPreference?: "WOMEN" | "MEN" | "EVERYONE" | null;

  @IsOptional() @IsBoolean()
  audioCallsEnabled?: boolean;

  @IsOptional() @IsBoolean()
  videoCallsEnabled?: boolean;

  @IsOptional() @IsString() @Length(1, 80)
  defaultAvatarId?: string | null;

  @IsOptional() @IsIn(["ONLINE", "OFFLINE", "DO_NOT_DISTURB", "AWAY"])
  presencePreference?: "ONLINE" | "OFFLINE" | "DO_NOT_DISTURB" | "AWAY";

  @IsOptional() @IsDateString({ strict: true })
  presencePreferenceStartsAt?: string | null;

  @IsOptional() @IsDateString({ strict: true })
  presencePreferenceExpiresAt?: string | null;
}

export class OnboardingProgressDto {
  @IsInt() @Min(1) @Max(7)
  step!: number;
}

export class OnboardingDateOfBirthDto {
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth!: string;
}

export class DeviceLocationEstimateDto {
  @IsIn(["DEVICE_GPS", "DEVICE_REGION"])
  source!: "DEVICE_GPS" | "DEVICE_REGION";

  @IsOptional() @IsString() @Length(1, 150)
  city?: string | null;

  @IsOptional() @IsString() @Length(1, 150)
  state?: string | null;

  @IsString() @Length(2, 2)
  countryCode!: string;
}

export class ProfilePreferencesDto {
  @IsOptional() @IsIn(["MALE", "FEMALE", "OTHER"])
  gender?: "MALE" | "FEMALE" | "OTHER";

  @IsOptional() @IsIn(["WOMEN", "MEN", "EVERYONE", null])
  discoveryPreference?: "WOMEN" | "MEN" | "EVERYONE" | null;

  @IsOptional() @IsBoolean()
  audioCallsEnabled?: boolean;

  @IsOptional() @IsBoolean()
  videoCallsEnabled?: boolean;

  @IsOptional() @IsBoolean()
  autoLocationEnabled?: boolean;

  @IsOptional() @IsBoolean()
  showLocation?: boolean;
}

export class SelectedCatalogueIdsDto {
  @IsArray() @IsString({ each: true }) @Length(1, 100, { each: true })
  ids!: string[];
}

export class EnableBackgroundWaitingDto {
  @IsUUID() installationId!: string;
  @IsUUID() registrationId!: string;
}
export class JoinWaitingCallDto {
  @IsIn(["AUDIO", "VIDEO"])
  mode!: "AUDIO" | "VIDEO";

  @IsOptional() @IsBoolean()
  directAudioJoin?: boolean;
}

export class StartCallDto {
  @IsOptional() @IsUUID()
  participantId?: string;

  @IsIn(["AUDIO", "VIDEO"])
  mode!: "AUDIO" | "VIDEO";

  @IsOptional() @IsArray() @IsString({ each: true }) @Length(1, 32, { each: true })
  languages?: string[];

  @IsOptional() @IsArray() @IsString({ each: true }) @Length(1, 32, { each: true })
  interests?: string[];

  @IsOptional() @IsIn(["UOKAY_DIRECT_AUDIO_WAITING_V1"])
  directAudioWaitingProtocol?: "UOKAY_DIRECT_AUDIO_WAITING_V1";
}

export class SubmitCallFeedbackDto {
  @IsInt() @Min(1) @Max(5)
  rating!: number;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(CALL_FEEDBACK_TAGS.length) @IsIn(CALL_FEEDBACK_TAGS, { each: true })
  tags?: CallFeedbackTag[];

  @IsOptional() @IsString() @MaxLength(500)
  privateComment?: string;
}

export class GrantCallRecordingConsentDto {
  @IsBoolean() @Equals(true)
  accepted!: true;

  @IsString() @Length(1, 40)
  version!: string;

  @IsString() @Length(1, 500)
  purpose!: string;
}

export class GrantQaCallRecordingDto extends GrantCallRecordingConsentDto {
  @IsBoolean() @Equals(true)
  indicatorAcknowledged!: true;
}

export class SafetyReportDto {
  @IsString() @Length(36, 36)
  subjectUserId!: string;

  @IsIn(["HARASSMENT", "INAPPROPRIATE_CONTENT", "UNDERAGE", "SPAM", "OTHER"])
  category!: "HARASSMENT" | "INAPPROPRIATE_CONTENT" | "UNDERAGE" | "SPAM" | "OTHER";

  @IsOptional() @IsString() @Length(0, 1000)
  details?: string;
}

export class BlockDto {
  @IsOptional() @IsString() @Length(0, 240)
  reason?: string;
}

export class AdminLoginDto {
  @IsEmail() @Length(3, 254)
  email!: string;

  @IsString() @Length(1, 200)
  password!: string;
}

export class CreateContactInquiryDto {
  @IsString() @Length(2, 120)
  name!: string;

  @IsEmail() @Length(5, 254)
  email!: string;

  @IsString() @Length(3, 160)
  subject!: string;

  @IsString() @Length(10, 4000)
  message!: string;

  @IsOptional() @IsString() @Length(0, 200)
  website?: string;
}

export class CreateDeletionRequestDto {
  @IsString() @Length(2, 120)
  name!: string;

  @IsEmail() @Length(5, 254)
  email!: string;

  @IsOptional() @IsString() @Matches(/^\+[1-9]\d{7,14}$/)
  accountPhoneE164?: string;

  @IsOptional() @IsString() @Length(0, 1000)
  message?: string;

  @IsOptional() @IsString() @Length(0, 200)
  website?: string;
}

export class UpdatePublicRequestStatusDto {
  @IsIn(["OPEN", "IN_PROGRESS", "RESOLVED", "SPAM"])
  status!: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "SPAM";
}

export class AdminListQueryDto {
  @IsOptional() @IsInt() @Min(1) @Max(1000)
  page?: number;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  limit?: number;
}

export class AdminUsersQueryDto extends AdminListQueryDto {
  @IsOptional() @IsString() @Length(1, 64)
  q?: string;

  @IsOptional() @IsIn(["ACTIVE", "SUSPENDED", "DELETION_PENDING"])
  status?: "ACTIVE" | "SUSPENDED" | "DELETION_PENDING";

  @IsOptional() @IsIn(["true", "false"])
  developmentSeed?: "true" | "false";
}

export class AdminFinanceQueryDto extends AdminListQueryDto {}

export class CreatorApplicationDto {
  @IsString() @Length(2, 80)
  displayName!: string;

  @IsString() @Length(20, 500)
  introduction!: string;

  @IsOptional() @IsString() @Length(3,100)
  plannedRoomTitle?:string;
  @IsOptional() @IsString() @Length(2,32)
  plannedRoomLanguage?:string;
  @IsOptional() @IsString() @Length(10,500)
  plannedRoomPurpose?:string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({each:true}) @Length(1,100,{each:true})
  plannedRoomInterestIds?:string[];
}

export class ReviewCreatorDto {
  @IsIn(["APPROVED", "REJECTED"])
  status!: "APPROVED" | "REJECTED";
}

export class ReviewSafetyReportDto {
  @IsIn(["REVIEWING", "RESOLVED", "DISMISSED"])
  status!: "REVIEWING" | "RESOLVED" | "DISMISSED";
}

export class AdminUserAccessDto {
  @IsIn(["ACTIVE", "SUSPENDED"])
  status!: "ACTIVE" | "SUSPENDED";

  // Additive for newer Admin clients: older clients retain the original contract.
  @IsOptional() @IsIn(["ACTIVE", "SUSPENDED"])
  expectedStatus?: "ACTIVE" | "SUSPENDED";
}

export class CreateFriendRequestDto {
  @IsUUID()
  userId!: string;
}

export class CreateConversationDto {
  @IsUUID()
  participantId!: string;
}

export class SendChatMessageDto {
  @IsString() @Length(1, 4000)
  body!: string;
}

export const SUPPORTED_MATCH_MODES = ["AUDIO", "VIDEO"] as const;

export class AdminCelebrityDesignationDto {
  @IsOptional() @IsBoolean()
  qaFeatured?: boolean;
  @IsBoolean()
  approved!: boolean;

  // Private administrative rationale, not a public profile field.
  @IsString() @Length(3, 240)
  reason!: string;
}
