/** Server-side routing capability; a requested route never enables an unimplemented transport. */
export type CallRoutingChoice = "LIVEKIT" | "P2P";
export type RoutingConfiguration = {
  qaPairOnly: boolean;
  liveKitConfigured: boolean;
  explicitRooms: boolean;
  p2pReady?: boolean;
};

export function canManageCallRouting(role: string): boolean {
  return role === "ADMIN";
}

// Same rule as existing call creation: dedicated QA pair restrictions are evaluated separately.
export function defaultCallProvider(config: RoutingConfiguration): "LOCAL_SIMULATION" | "LIVEKIT_LOCAL" {
  return !config.qaPairOnly && config.liveKitConfigured && config.explicitRooms ? "LIVEKIT_LOCAL" : "LOCAL_SIMULATION";
}

/** Signaling-only calls are permitted solely inside an isolated test process.
 * Never allow a development or production request to create a pretend media call. */
export function usableCallProvider(provider: string, isolatedTest: boolean, p2pReady = false): boolean {
  return provider === "LIVEKIT_LOCAL" || (p2pReady && provider === "P2P") || (isolatedTest && provider === "LOCAL_SIMULATION");
}

export function newCallProvider(selected: CallRoutingChoice, config: RoutingConfiguration) {
  if (selected === "P2P") return config.p2pReady ? "P2P" : "P2P_UNAVAILABLE";
  return defaultCallProvider(config);
}

/** The only supported P2P protocol after the authenticated session-bound
 * handshake exists. Old clients omit it; unknown future versions do not count. */
export const P2P_PROTOCOL = "UOKAY_P2P_V1";
export function compatibleOneToOneProvider(selected: CallRoutingChoice, config: RoutingConfiguration, liveKitProvider: string, callerCapability?: unknown, receiverCapability?: unknown) {
  if (selected === "LIVEKIT") return liveKitProvider;
  if (!config.p2pReady) return "P2P_UNAVAILABLE";
  if (callerCapability === P2P_PROTOCOL && receiverCapability === P2P_PROTOCOL) return "P2P";
  // Deliberate compatible route, never local simulation or unsupported P2P.
  return liveKitProvider === "LIVEKIT_LOCAL" ? liveKitProvider : "P2P_UNAVAILABLE";
}

export function callRoutingStatus(config: RoutingConfiguration, selected: CallRoutingChoice = "LIVEKIT") {
  const liveKitReady = defaultCallProvider(config) === "LIVEKIT_LOCAL";
  return {
    selectedRoute: selected,
    defaultProvider: newCallProvider(selected, config),
    liveKitScope: config.qaPairOnly && config.liveKitConfigured ? "QA_PAIR_ONLY" as const : liveKitReady ? "CONFIGURED" as const : "UNAVAILABLE" as const,
    p2pReady: config.p2pReady === true,
    canChangeRoute: config.p2pReady === true || selected === "P2P",
    p2pUnavailableReason: "Peer-to-peer media, TURN credentials and mixed-client capability negotiation are not verified.",
    groupRoute: "LIVEKIT" as const,
    appliesTo: "NEW_ONE_TO_ONE_CALLS" as const,
  };
}

export function routingSelectionDecision(value: unknown, config: RoutingConfiguration, selected: CallRoutingChoice = "LIVEKIT") {
  if (value !== "LIVEKIT" && value !== "P2P") return "INVALID" as const;
  if (value === "P2P") return !config.p2pReady ? "P2P_NOT_READY" as const : selected === "P2P" ? "UNCHANGED" as const : "CHANGE" as const;
  if (selected === "P2P") return "CHANGE" as const; // allow emergency rollback even if LiveKit is currently offline
  // An existing LiveKit preference is a no-op, not a deployed route change.
  return callRoutingStatus(config).liveKitScope === "UNAVAILABLE" ? "LIVEKIT_UNAVAILABLE" as const : "UNCHANGED" as const;
}
