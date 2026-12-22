export interface QaOtpCredential {
  phoneE164: string;
  /** Null is permitted only for an explicit owner-provisioned QA enrollment credential. */
  userId: string | null;
  code: string;
  enrollment?: true;
}
