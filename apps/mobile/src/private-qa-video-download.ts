/** Testable private media response validation. The fixed expected metadata is
 * supplied by the pinned approved-video contract, never by an arbitrary URL. */
export type PrivateMediaMetadata = { bytes: number; contentType: string; sha256: string };
export type PrivateMediaFile = {
  uri: string;
  write: (bytes: Uint8Array) => Promise<void>;
  size: () => number;
  sha256: () => Promise<string>;
  release: () => void;
};
export type PreparedPrivateMedia = { uri: string; release: () => void };

const unavailable = () => new Error("The private video could not be downloaded safely. Please retry.");
function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw unavailable();
}
async function discard(response: Response) {
  await response.body?.cancel().catch(() => undefined);
}

/** A full response is bounded before allocation and checked on every chunk.
 * Rejected/unauthenticated/partial responses never become playable files. */
export async function prepareVerifiedPrivateMedia(
  response: Response,
  expected: PrivateMediaMetadata,
  createFile: () => PrivateMediaFile,
  signal?: AbortSignal,
): Promise<PreparedPrivateMedia> {
  if (response.status !== 200 || response.redirected || response.headers.get("content-length") !== String(expected.bytes) ||
      response.headers.get("content-type") !== expected.contentType || response.headers.get("etag") !== `"${expected.sha256}"` ||
      !Number.isSafeInteger(expected.bytes) || expected.bytes < 1 || expected.bytes > 12 * 1024 * 1024 ||
      !/^[A-F0-9]{64}$/.test(expected.sha256) || !response.body || signal?.aborted) {
    await discard(response);
    throw unavailable();
  }
  const data = new Uint8Array(expected.bytes);
  let received = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      assertNotAborted(signal);
      const chunk = await reader.read();
      if (chunk.done) break;
      if (received + chunk.value.byteLength > expected.bytes) throw unavailable();
      data.set(chunk.value, received);
      received += chunk.value.byteLength;
    }
    assertNotAborted(signal);
    if (received !== expected.bytes) throw unavailable();
  } catch {
    await reader.cancel().catch(() => undefined);
    throw unavailable();
  } finally { reader.releaseLock(); }

  let file: PrivateMediaFile | undefined;
  try {
    file = createFile();
    await file.write(data);
    assertNotAborted(signal);
    if (file.size() !== expected.bytes || (await file.sha256()).toUpperCase() !== expected.sha256) throw unavailable();
    assertNotAborted(signal);
    return { uri: file.uri, release: file.release };
  } catch {
    file?.release();
    throw unavailable();
  }
}
