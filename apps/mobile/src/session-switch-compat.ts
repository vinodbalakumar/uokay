export interface SessionSwitchCapabilities {
  sessionSwitchProtocol: number;
}

export class SessionSwitchUnsupportedError extends Error {
  constructor() {
    super("This server does not support safe sign-in switching yet. Update UOkay or contact support.");
    this.name = "SessionSwitchUnsupportedError";
  }
}

export class SessionSwitchCapabilityUnavailableError extends Error {
  constructor() {
    super("Could not verify safe sign-in. Check your connection and try again.");
    this.name = "SessionSwitchCapabilityUnavailableError";
  }
}

export async function requireSessionSwitchProtocol(
  readCapabilities: () => Promise<SessionSwitchCapabilities>,
): Promise<void> {
  let capabilities: SessionSwitchCapabilities;
  try {
    capabilities = await readCapabilities();
  } catch (error) {
    if (typeof error === "object" && error !== null && "statusCode" in error && error.statusCode === 404) {
      throw new SessionSwitchUnsupportedError();
    }
    throw new SessionSwitchCapabilityUnavailableError();
  }
  if (!capabilities || capabilities.sessionSwitchProtocol !== 1) throw new SessionSwitchUnsupportedError();
}

export async function afterSessionSwitchProtocol<T>(
  readCapabilities: () => Promise<SessionSwitchCapabilities>,
  operation: () => Promise<T>,
): Promise<T> {
  await requireSessionSwitchProtocol(readCapabilities);
  return operation();
}
