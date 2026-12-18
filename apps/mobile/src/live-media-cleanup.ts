type DisconnectableRoom = { disconnect: () => void | Promise<unknown> };

/** Disconnect the transport and release native audio resources once per room. */
export function createLiveMediaCleanup(
  room: DisconnectableRoom,
  stopAudioSession: () => void | Promise<unknown>,
): () => Promise<void> {
  let cleanup: Promise<void> | undefined;

  return () => {
    if (cleanup) return cleanup;
    cleanup = (async () => {
      try {
        await room.disconnect();
      } catch {
        // Continue releasing local resources even if the transport is already gone.
      }
      try {
        await stopAudioSession();
      } catch {
        // A stopped or unavailable native session is already safe to leave behind.
      }
    })();
    return cleanup;
  };
}
