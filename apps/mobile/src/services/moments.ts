import type { CallMode, FeedCard, FeedPage, UserProfile } from "@uokay/contracts";

type Transport = (url: string, init: {
  method: "GET" | "POST"; headers: Record<string, string>; body?: string;
  signal: AbortSignal; redirect: "error"; credentials: "omit";
}) => Promise<Pick<Response, "status" | "headers" | "url" | "redirected" | "json" | "arrayBuffer">>;

export class MomentError extends Error {
  constructor(readonlyStatus: number) {
    super("Moments unavailable");
    this.status = readonlyStatus;
  }
  readonly status: number;
}

export function momentsEnabled(dev: boolean, flag?: string, origin?: string) {
  return dev && flag === "synthetic" && !!origin &&
    /^http:\/\/(127\.0\.0\.1|10\.0\.2\.2):[1-9]\d{0,4}$/.test(origin) &&
    Number(origin.split(":")[2]) <= 65535;
}

export function callMode(profile?: UserProfile): CallMode | null {
  if (!profile?.online || profile.presence !== "AVAILABLE") return null;
  if (profile.callAvailability === "AUDIO" && profile.audioCallsEnabled) return "AUDIO";
  if (profile.callAvailability === "VIDEO" && profile.videoCallsEnabled) return "VIDEO";
  return null;
}

function uuid(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))
    throw new MomentError(0);
}

function card(value: FeedCard): FeedCard {
  const { id, creatorId, kind, priceUCoins, locked } = value;
  uuid(id);
  uuid(creatorId);
  if (!["PREMIUM", "FREE", "STORY"].includes(kind) || typeof locked !== "boolean" ||
      (kind === "PREMIUM" ? priceUCoins !== 5 : priceUCoins !== 0 || locked)) throw new MomentError(0);
  return { id, creatorId, kind, priceUCoins, locked };
}

export function momentsApi(dev: boolean, flag: string | undefined, origin: string | undefined,
  token: string, send: Transport, signal: AbortSignal) {
  if (!momentsEnabled(dev, flag, origin) || !token) throw new MomentError(0);
  async function request(path: string, post = false) {
    const url = origin + "/api/v1/" + path;
    const response = await send(url, {
      signal, redirect: "error", credentials: "omit", method: post ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Cache-Control": "no-store",
        ...(post ? { "Content-Type": "application/json" } : {}) },
      ...(post ? { body: "{}" } : {}),
    });
    if (response.redirected || response.url !== url || signal.aborted) throw new MomentError(0);
    if (response.status !== (post ? 201 : 200) && !(post && response.status === 200))
      throw new MomentError(response.status);
    return response;
  }

  return {
    async list(): Promise<FeedPage> {
      const { data } = await (await request("feed")).json();
      const stories: FeedCard[] = data.stories.map(card);
      const posts: FeedCard[] = data.posts.map(card);
      const all = [...stories, ...posts];
      if (all.length > 100 || new Set(all.map(p => p.id)).size !== all.length ||
          stories.some(p => p.kind !== "STORY") || posts.some(p => p.kind === "STORY"))
        throw new MomentError(0);
      return { stories, posts };
    },
    async unlock(item: FeedCard) {
      const p = card(item);
      if (!p.locked) throw new MomentError(0);
      const result = card((await (await request("feed/" + p.id + "/unlock", true)).json()).data);
      if (result.id !== p.id || result.creatorId !== p.creatorId || result.kind !== "PREMIUM" || result.locked)
        throw new MomentError(0);
      return result;
    },
    async report(id: string) {
      uuid(id);
      if ((await (await request("feed/" + id + "/report", true)).json()).data.received !== true)
        throw new MomentError(0);
    },
    async block(id: string) {
      uuid(id);
      if ((await (await request("safety/blocks/" + id, true)).json()).data.blocked !== true)
        throw new MomentError(0);
    },
    async media(item: FeedCard) {
      const p = card(item);
      const res = await request("feed/" + p.id + (p.locked ? "/preview" : "/full"));
      const size = Number(res.headers.get("content-length"));
      if (res.headers.get("content-type") !== "image/png" || !/no-store/.test(res.headers.get("cache-control") ?? "")
          || !Number.isInteger(size) || size < 45 || size > 16384) throw new MomentError(0);
      const bytes = new Uint8Array(await res.arrayBuffer());
      const view = new DataView(bytes.buffer);
      if (signal.aborted || bytes.length !== size || view.getUint32(0) !== 0x89504e47 ||
          view.getUint32(4) !== 0x0d0a1a0a || view.getUint32(12) !== 0x49484452 ||
          view.getUint32(16) !== 64 || view.getUint32(20) !== 64) throw new MomentError(0);
      let raw = "";
      for (const value of bytes) raw += String.fromCharCode(value);
      return "data:image/png;base64," + btoa(raw);
    },
  };
}
