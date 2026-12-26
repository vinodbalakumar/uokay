import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminApiError, changeAdminPassword, createAdminReleaseNote, getAdminHealth, getAdminReleaseNotes, getAdminResource, getAdminUserDetails, getQaOtpTargets, getSpinRewardConfig, readQaOtpCode, reviewCreatorApplication, reviewSafetyReport, setAdminReleaseNotePublished, signIn, updateAdminUserAccess, updateSpinRewardConfig } from "./api";

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("admin API client", () => {
  it("loads health without attaching an administrator credential", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { status: "ok", dependencies: { postgres: "ok" }, mode: "development" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getAdminHealth()).resolves.toMatchObject({ status: "ok", dependencies: { postgres: "ok" } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/health");
    expect(new Headers(init.headers).has("Authorization")).toBe(false);
    expect(init.cache).toBe("no-store");
  });

  it("uses authenticated audited release-note endpoints and keeps publication separate", async () => {
    const note = { id: "note-1", platform: "IOS", appVersion: "1.2.0", buildId: "ios-120", channel: "PUBLIC", releasedAt: "2026-12-23T12:00:00.000Z", publishedAt: null, createdAt: "2026-12-23T12:00:00.000Z", fixes: ["Fix a synthetic issue"], improvements: [] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: { items: [note] } }))
      .mockResolvedValueOnce(jsonResponse({ data: note }))
      .mockResolvedValueOnce(jsonResponse({ data: { id: "note-1", publishedAt: "2026-12-23T12:05:00.000Z" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getAdminReleaseNotes("admin-token")).resolves.toEqual([note]);
    await createAdminReleaseNote("admin-token", { platform: "IOS", appVersion: "1.2.0", buildId: "ios-120", channel: "PRIVATE_QA", releasedAt: "2026-12-23T12:00:00.000Z", fixes: ["Synthetic only"], improvements: [] });
    await setAdminReleaseNotePublished("admin-token", "note-1", true);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:8080/api/v1/admin/release-notes?limit=50",
      "http://localhost:8080/api/v1/admin/release-notes",
      "http://localhost:8080/api/v1/admin/release-notes/note-1/publication",
    ]);
    expect(new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers).get("Authorization")).toBe("Bearer admin-token");
    expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)).channel).toBe("PRIVATE_QA");
    expect(JSON.parse(String((fetchMock.mock.calls[2]?.[1] as RequestInit).body))).toEqual({ published: true });
  });

  it("sends credentials and returns the API-issued admin session", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      data: { accessToken: "signed-token", expiresIn: 900, admin: { id: "admin-1", email: "ops@example.test", role: "ADMIN", canIssueQaOtpCodes: true } },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const session = await signIn("ops@example.test", "strong-password");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/auth/login");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ email: "ops@example.test", password: "strong-password" });
    expect(session.accessToken).toBe("signed-token");
    expect(session.admin?.role).toBe("ADMIN");
    expect(session.admin?.canIssueQaOtpCodes).toBe(true);
  });

  it("requests an authenticated page and unwraps list data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      data: { items: [{ id: "user-1", nickname: "Anya" }], page: 2, pageSize: 20, total: 24 },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getAdminResource("/admin/users", "signed-token", 2);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/users?page=2&limit=20");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer signed-token");
    expect(result).toMatchObject({ page: 2, pageSize: 20, total: 24, items: [{ id: "user-1" }] });
  });

  it("URL-encodes scoped member filters and gets member details", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: { items: [], page: 1, pageSize: 20, total: 0 } }))
      .mockResolvedValueOnce(jsonResponse({ data: { id: "user-1", activity: {}, accessHistory: [] } }));
    vi.stubGlobal("fetch", fetchMock);

    await getAdminResource("/admin/users", "signed-token", 1, { q: "A & B", status: "ACTIVE", developmentSeed: "false" });
    await getAdminUserDetails("user-1", "signed-token");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://localhost:8080/api/v1/admin/users?page=1&limit=20&q=A+%26+B&status=ACTIVE&developmentSeed=false");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("http://localhost:8080/api/v1/admin/users/user-1");
  });

  it("keeps an unimplemented endpoint visibly distinguishable from empty data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ message: "Not found" }, 404)));

    await expect(getAdminResource("/admin/rooms", "signed-token")).rejects.toMatchObject<Partial<AdminApiError>>({
      name: "AdminApiError",
      status: 404,
    });
  });

  it("rejects a success response that does not contain an access token", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: { admin: { role: "ADMIN" } } })));

    await expect(signIn("ops@example.test", "password")).rejects.toMatchObject<Partial<AdminApiError>>({
      name: "AdminApiError",
      status: 502,
    });
  });

  it("posts self-service password changes only to the authenticated endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { changed: true, reauthenticate: true } }));
    vi.stubGlobal("fetch", fetchMock);
    const input = { currentPassword: "old-password-value", newPassword: "new-password-value-long", confirmPassword: "new-password-value-long" };

    await changeAdminPassword(input, "admin-session-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/auth/change-password");
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer admin-session-token");
    expect(JSON.parse(String(init.body))).toEqual(input);
  });

  it("rejects malformed password-change results", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: { changed: true } })));
    await expect(changeAdminPassword({ currentPassword: "x", newPassword: "y", confirmPassword: "y" }, "admin-token"))
      .rejects.toMatchObject<Partial<AdminApiError>>({ status: 502 });
  });

  it("loads only the ten approved QA suffixes with no-store requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { items: [
      ...Array.from({ length: 10 }, (_, index) => ({ suffix: String(1680 + index), available: index !== 2, challengeStatus: index === 0 ? "ACTIVE" : "NONE", expiresAt: index === 0 ? "2026-12-22T21:00:00.000Z" : null })),
    ] } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getQaOtpTargets("owner-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/qa-otp/targets");
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer owner-token");
    expect(result.map((target) => target.suffix)).toEqual(Array.from({ length: 10 }, (_, index) => String(1680 + index)));
  });

  it("reads only the active app-requested code with a no-store owner-authenticated request", async () => {
    const syntheticCode = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: {
      suffix: "1680", code: syntheticCode, expiresAt: "2026-12-22T21:00:00.000Z",
    } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await readQaOtpCode("1680", "owner-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/qa-otp/1680/read");
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer owner-token");
    expect(result).toEqual({ suffix: "1680", code: syntheticCode, expiresAt: "2026-12-22T21:00:00.000Z" });
  });

  it("rejects a malformed code response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: {
      suffix: "1680", code: "not-a-code", expiresAt: "2026-12-22T21:00:00.000Z",
    } })));
    await expect(readQaOtpCode("1680", "owner-token")).rejects.toMatchObject<Partial<AdminApiError>>({ status: 502 });
  });

  it("records a creator review decision with the admin session", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { id: "app-1", status: "APPROVED" } }));
    vi.stubGlobal("fetch", fetchMock);

    await reviewCreatorApplication("app-1", "APPROVED", "signed-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/creators/app-1/review");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer signed-token");
    expect(JSON.parse(String(init.body))).toEqual({ status: "APPROVED" });
  });

  it("records a safety report decision with the admin session", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { id: "report-1", status: "RESOLVED", updatedAt: "2026-12-12T12:00:00.000Z" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await reviewSafetyReport("report-1", "RESOLVED", "signed-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/reports/report-1/review");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer signed-token");
    expect(JSON.parse(String(init.body))).toEqual({ status: "RESOLVED" });
    expect(result.status).toBe("RESOLVED");
  });

  it("rejects a report review response with a mismatched status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: { id: "report-1", status: "DISMISSED", updatedAt: "2026-12-12T12:00:00.000Z" } })));

    await expect(reviewSafetyReport("report-1", "RESOLVED", "signed-token")).rejects.toMatchObject<Partial<AdminApiError>>({
      name: "AdminApiError",
      status: 502,
    });
  });

  it("updates a member's access with the admin session and reports revoked sessions", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { id: "user-1", status: "SUSPENDED", updatedAt: "2026-12-12T12:00:00.000Z", revokedSessions: 2 } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await updateAdminUserAccess("user-1", "SUSPENDED", "signed-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/users/user-1/access");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer signed-token");
    expect(JSON.parse(String(init.body))).toEqual({ status: "SUSPENDED" });
    expect(result).toMatchObject({ id: "user-1", status: "SUSPENDED", revokedSessions: 2 });
  });

  it("accepts a configured zero-credit Better Luck outcome from the API", async () => {
    const config = {
      id: "spin-policy",
      enabled: true,
      cooldownHours: 24,
      rewards: [
        { id: "reward-better-luck", displayName: "Better Luck", color: "#7B61FF", sortOrder: 0, credits: 0, weightBasisPoints: 2500 },
        { id: "reward-ten", displayName: "10 UCoins", color: "#EC008C", sortOrder: 1, credits: 10, weightBasisPoints: 7500 },
      ],
      updatedAt: "2026-12-16T12:00:00.000Z",
      unit: "DEMO_UCOINS",
      isSimulation: true,
      hasCashValue: false,
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: config })));

    await expect(getSpinRewardConfig("signed-token")).resolves.toMatchObject({
      rewards: [
        { id: "reward-better-luck", displayName: "Better Luck", color: "#7B61FF", sortOrder: 0, credits: 0, weightBasisPoints: 2500 },
        { id: "reward-ten", displayName: "10 UCoins", color: "#EC008C", sortOrder: 1, credits: 10, weightBasisPoints: 7500 },
      ],
      unit: "DEMO_UCOINS",
      hasCashValue: false,
    });
  });

  it("sends a zero-credit Better Luck outcome in the spin config update", async () => {
    const config = {
      id: "spin-policy",
      enabled: true,
      cooldownHours: 24,
      rewards: [{ id: "reward-better-luck", displayName: "Better Luck", color: "#7B61FF", sortOrder: 0, credits: 0, weightBasisPoints: 2500 }, { id: "reward-fifty", displayName: "50 UCoins", color: "#1683FF", sortOrder: 1, credits: 50, weightBasisPoints: 7500 }],
      updatedAt: "2026-12-16T12:00:00.000Z",
      unit: "DEMO_UCOINS",
      isSimulation: true,
      hasCashValue: false,
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: config }));
    vi.stubGlobal("fetch", fetchMock);

    await updateSpinRewardConfig("signed-token", { enabled: true, cooldownHours: 24, rewards: [{ ...config.rewards[0]! }, { displayName: "50 UCoins", color: "#1683FF", sortOrder: 1, credits: 50, weightBasisPoints: 7500 }] });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/spin/config");
    expect(init.method).toBe("PATCH");
    const sent = JSON.parse(String(init.body)) as { rewards: Array<Record<string, unknown>> };
    expect(sent.rewards).toEqual([
      { id: "reward-better-luck", displayName: "Better Luck", color: "#7B61FF", sortOrder: 0, credits: 0, weightBasisPoints: 2500 },
      { displayName: "50 UCoins", color: "#1683FF", sortOrder: 1, credits: 50, weightBasisPoints: 7500 },
    ]);
  });

  it("rejects a member access result that does not match the requested state", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: { id: "user-1", status: "ACTIVE", updatedAt: "2026-12-12T12:00:00.000Z", revokedSessions: 0 } })));

    await expect(updateAdminUserAccess("user-1", "SUSPENDED", "signed-token")).rejects.toMatchObject<Partial<AdminApiError>>({
      name: "AdminApiError",
      status: 502,
    });
  });
});

describe("reviewed member access",()=>{
  it("adds expectedStatus only for newer confirmation-aware clients",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(jsonResponse({data:{id:"user-1",status:"SUSPENDED",updatedAt:"2026-12-12T12:00:00.000Z",revokedSessions:2}}));
    vi.stubGlobal("fetch",fetchMock);
    await updateAdminUserAccess("user-1","SUSPENDED","signed-token","ACTIVE");
    const init=fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(String(init.body))).toEqual({status:"SUSPENDED",expectedStatus:"ACTIVE"});
    vi.unstubAllGlobals();
  });
});
