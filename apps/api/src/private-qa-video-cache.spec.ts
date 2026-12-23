import { describe, expect, it, jest } from "@jest/globals";
import { setPrivateQaVideoNoCache } from "./private-qa-video-cache.js";

describe("private QA video cache headers", () => {
  it("sets no-store for the video route before auth can reject it", () => {
    const setHeader = jest.fn<(name: string, value: string) => void>();

    expect(setPrivateQaVideoNoCache("/api/v1/spin/qa/video", setHeader)).toBe(true);
    expect(setHeader.mock.calls).toEqual([
      ["Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate"],
      ["Pragma", "no-cache"],
    ]);
  });

  it("covers private subroutes and strips query strings", () => {
    const setHeader = jest.fn<(name: string, value: string) => void>();

    expect(setPrivateQaVideoNoCache("/api/v1/spin/qa/video/metadata?cache=1", setHeader)).toBe(true);
    expect(setHeader).toHaveBeenCalledTimes(2);
  });

  it("covers Nest route-relative paths without matching similarly named routes", () => {
    const setHeader = jest.fn<(name: string, value: string) => void>();

    expect(setPrivateQaVideoNoCache("spin/qa/video/metadata", setHeader)).toBe(true);
    expect(setPrivateQaVideoNoCache("/api/v1/spin/qa/videoish", setHeader)).toBe(false);
    expect(setHeader).toHaveBeenCalledTimes(2);
  });

  it("does not change headers on other API routes or prefix lookalikes", () => {
    const setHeader = jest.fn<(name: string, value: string) => void>();

    expect(setPrivateQaVideoNoCache("/api/v1/profile/me", setHeader)).toBe(false);
    expect(setPrivateQaVideoNoCache("/api/v1/spin/qa/videoish", setHeader)).toBe(false);
    expect(setHeader).not.toHaveBeenCalled();
  });
});
