import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createAccessTokenFamily, createSessionGeneration, createSingleFlight, handleRefreshFailure } from "../src/session-generation.ts";
import { fetchWithSessionRefresh } from "../src/session-http.ts";

test("short-lived access tokens refresh once over HTTP; transient 503 keeps the session for retry", async () => {
  let refreshCalls = 0;
  let failNextRefresh = true;
  let activeRefresh = "synthetic-refresh-0";
  const expiryByAccess = new Map();
  const server = createServer(async (request, response) => {
    if (request.url === "/protected") {
      const access = request.headers.authorization?.replace(/^Bearer /, "");
      if (!access || (expiryByAccess.get(access) ?? 0) <= Date.now()) {
        response.writeHead(401, { "content-type": "application/json" }).end('{"error":"ACCESS_EXPIRED"}');
        return;
      }
      response.writeHead(200, { "content-type": "application/json" }).end('{"data":"synthetic-ok"}');
      return;
    }
    if (request.url !== "/refresh" || request.method !== "POST") {
      response.writeHead(404).end();
      return;
    }
    refreshCalls += 1;
    let body = "";
    for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    if (failNextRefresh) {
      failNextRefresh = false;
      response.writeHead(503, { "content-type": "application/json" }).end('{"error":"TEMPORARY"}');
      return;
    }
    if (input.refreshToken !== activeRefresh) {
      response.writeHead(401).end('{"error":"REFRESH_INVALID"}');
      return;
    }
    activeRefresh = "synthetic-refresh-1";
    const accessToken = "synthetic-access-1";
    expiryByAccess.set(accessToken, Date.now() + 10_000);
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ accessToken, refreshToken: activeRefresh }));
    return;
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const shortLivedAccess = "synthetic-access-0";
  expiryByAccess.set(shortLivedAccess, Date.now() + 50);
  let session = { accessToken: shortLivedAccess, refreshToken: "synthetic-refresh-0" };
  const gate = createSessionGeneration();
  const refreshFlight = createSingleFlight();
  const send = (accessToken) => fetch(`${origin}/protected`, { headers: { authorization: `Bearer ${accessToken}` } });
  const refresh = () => refreshFlight.run(async () => {
    const generation = gate.capture();
    try {
      const response = await fetch(`${origin}/refresh`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!response.ok) throw { statusCode: response.status, code: "SERVICE_UNAVAILABLE" };
      const renewed = await response.json();
      if (gate.isCurrent(generation)) session = renewed;
      return gate.isCurrent(generation) ? renewed : null;
    } catch (error) {
      const failure = error?.statusCode ? error : { statusCode: 0, code: "NETWORK_UNAVAILABLE" };
      await handleRefreshFailure(gate, generation, failure, {
        onSessionReplaced: () => {},
        onUnauthorized: () => { session = null; gate.end(); },
      });
      return null;
    }
  });

  try {
    await new Promise((resolve) => setTimeout(resolve, 70));
    const firstWave = await Promise.all(Array.from({ length: 3 }, () => fetchWithSessionRefresh(send, session.accessToken, refresh)));
    assert.deepEqual(firstWave.map((response) => response.status), [401, 401, 401]);
    assert.equal(refreshCalls, 1);
    assert.equal(session.refreshToken, "synthetic-refresh-0");
    assert.equal(gate.isCurrent(0), true);

    const secondWave = await Promise.all(Array.from({ length: 3 }, () => fetchWithSessionRefresh(send, session.accessToken, refresh)));
    assert.deepEqual(secondWave.map((response) => response.status), [200, 200, 200]);
    assert.equal(refreshCalls, 2);
    assert.equal(session.refreshToken, "synthetic-refresh-1");
    assert.equal(gate.isCurrent(0), true);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("rotated access tokens resolve only within the same local sign-in", () => {
  const family = createAccessTokenFamily();
  family.remember("old");
  family.remember("new");
  assert.equal(family.latest("old"), "new");
  assert.equal(family.latest("unknown"), "unknown");
  assert.equal(family.has("unknown"), false);
  family.clear();
  family.remember("other-account");
  assert.equal(family.has("old"), false);
  assert.equal(family.latest("old"), "old");
});