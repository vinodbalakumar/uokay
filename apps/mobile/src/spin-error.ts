type SpinApiError = {
  code?: unknown;
  statusCode?: unknown;
};

/** Keep API and infrastructure details out of customer-facing spin screens. */
export function spinErrorMessage(error: unknown): string {
  const apiError = error && typeof error === "object" ? error as SpinApiError : null;
  if (apiError?.code === "UNAUTHENTICATED" || apiError?.statusCode === 401) {
    return "Please sign in again to check your spin rewards.";
  }
  if (apiError?.code === "NETWORK_UNAVAILABLE" || apiError?.code === "API_NOT_CONFIGURED") {
    return "We couldn’t connect. Check your connection and try again.";
  }
  if (apiError?.code === "SPIN_COOLDOWN") {
    return "Your next spin isn’t ready yet. Refresh to check your availability.";
  }
  if (apiError?.code === "SPIN_UNAVAILABLE") {
    return "Spin rewards aren’t available right now. Refresh to check again.";
  }
  if (apiError?.code === "SPIN_AD_GRANT_UNAVAILABLE") return "The ad reward has not been verified yet. Refresh to check again.";
  if (apiError?.code === "SPIN_AD_LIMIT_REACHED") return "You have reached your 10 verified ad views in 24 hours.";
  if (apiError?.code === "SPIN_AD_ATTEMPT_LIMIT") return "Too many ad attempts. Please try again later.";
  if (apiError?.code === "SPIN_AD_PENDING") return "A previous ad is still awaiting verification.";
  if (apiError?.code === "SPIN_AD_UNAVAILABLE") return "Rewarded ads are unavailable right now.";
  if (apiError?.code === "SPIN_CONFIG_INVALID") {
    return "Spin rewards need an update before you can spin. Please try again later.";
  }
  if (apiError?.code === "SPIN_CLAIM_STORAGE_ERROR") {
    return "This device couldn’t save your spin request safely. Check device storage and try again.";
  }
  if (typeof apiError?.statusCode === "number" && apiError.statusCode >= 500) {
    return "The spin service had a problem. Please try again shortly.";
  }
  return "Spin rewards are temporarily unavailable. Please try again.";
}
