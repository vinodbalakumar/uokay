/**
 * Shared interaction metadata for controlled forms.
 * Keep validation computation separate from whether an error is visible.
 */
export type FieldInteractionState<T = unknown> = {
  initialValue: T;
  touched: boolean;
  dirty: boolean;
};

export type LoginFormValidity = {
  countryValid: boolean;
  phoneValid: boolean;
  ageConfirmed: boolean;
  legalConsentValid: boolean;
  submitting: boolean;
};

export function createFieldInteractionState<T>(initialValue: T): FieldInteractionState<T> {
  return { initialValue, touched: false, dirty: false };
}

export function markFieldTouched<T>(state: FieldInteractionState<T>): FieldInteractionState<T> {
  return state.touched ? state : { ...state, touched: true };
}

export function markFieldDirty<T>(state: FieldInteractionState<T>, currentValue: T): FieldInteractionState<T> {
  const dirty = !Object.is(state.initialValue, currentValue);
  return state.dirty === dirty ? state : { ...state, dirty };
}

export function getVisibleFieldError(
  error: string | null,
  state: FieldInteractionState<unknown>,
  submitAttempted = false,
): string | null {
  return state.touched || submitAttempted ? error : null;
}

/** This controls the action state only. It never changes field error visibility. */
export function canRequestOtp(validity: LoginFormValidity): boolean {
  return validity.countryValid && validity.phoneValid && validity.ageConfirmed && validity.legalConsentValid && !validity.submitting;
}
