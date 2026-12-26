/**
 * The existing native P2P handshake acquires microphone media before negotiation.
 * Waiting-origin calls must not acquire mic media until a connected explicit
 * unmute. Deny that path until no-capture negotiation and replaceTrack are proven
 * on both native peers. False/omitted preserves existing direct-call behavior.
 */
export function canStartP2pInitialMedia(initialMicrophoneMuted = false): boolean {
  return initialMicrophoneMuted === false;
}
