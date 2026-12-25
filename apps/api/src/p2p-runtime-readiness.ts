/** Remains false until native direct+relay QA, session binding, privacy/peer-IP
 * disclosure and production TURN deployment have been independently verified.
 * Do not change via an environment or Admin override. */
export const P2P_RUNTIME_READY: boolean = false;

// A separate release gate: media proof alone never enables P2P for a mixed
// population. A future session-bound, expiring capability handshake must be
// verified for both participants and invalidated when either session switches.
export const P2P_CLIENT_NEGOTIATION_READY: boolean = false;
export const P2P_ROUTING_READY = P2P_RUNTIME_READY && P2P_CLIENT_NEGOTIATION_READY;