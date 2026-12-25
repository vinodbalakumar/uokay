/** Server-side routing capability; a requested route never enables an unimplemented transport. */
export type CallRoutingChoice = "LIVEKIT" | "P2P";
export type RoutingConfiguration = {
  qaPairOnly: boolean;
  liveKitConfigured: boolean;
  explicitRooms: boolean;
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
export function usableCallProvider(provider: string, isolatedTest: boolean): boolean {
  return provider === "LIVEKIT_LOCAL" || (isolatedTest && provider === "LOCAL_SIMULATION");
}

export function callRoutingStatus(config: RoutingConfiguration) {
  const liveKitReady = defaultCallProvider(config) === "LIVEKIT_LOCAL";
  return {
    selectedRoute: "LIVEKIT" as const,
    defaultProvider: defaultCallProvider(config),
    liveKitScope: config.qaPairOnly && config.liveKitConfigured ? "QA_PAIR_ONLY" as const : liveKitReady ? "CONFIGURED" as const : "UNAVAILABLE" as const,
    p2pReady: false as const,
    canChangeRoute: false as const,
    p2pUnavailableReason: "Peer-to-peer signaling, TURN credentials and native interoperability are not verified.",
    groupRoute: "LIVEKIT" as const,
    appliesTo: "NEW_ONE_TO_ONE_CALLS" as const,
  };
}

export function routingSelectionDecision(value: unknown, config: RoutingConfiguration) {
  if (value !== "LIVEKIT" && value !== "P2P") return "INVALID" as const;
  if (value === "P2P") return "P2P_NOT_READY" as const;
  // An existing LiveKit preference is a no-op, not a deployed route change.
  return callRoutingStatus(config).liveKitScope === "UNAVAILABLE" ? "LIVEKIT_UNAVAILABLE" as const : "UNCHANGED" as const;
}
