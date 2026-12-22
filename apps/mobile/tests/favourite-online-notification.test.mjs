import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

test("favourite availability in-app item opens the persistent Favourites tab", () => {
  const app = readFileSync(join(import.meta.dirname, "../App.tsx"), "utf8");
  const inbox = readFileSync(join(import.meta.dirname, "../src/NotificationsInbox.tsx"), "utf8");
  const sessions = readFileSync(join(import.meta.dirname, "../src/SessionsScreen.tsx"), "utf8");
  assert.match(app, /onOpen=\{\(item\) => \{ if \(item\.kind !== "FAVOURITE_AVAILABLE"\) return;[\s\S]*?setSessionsInitialTab\("favourites"\); setScreen\("history"\); \}\}/);
  assert.match(inbox, /onOpen\?: \(notification: NotificationView\) => void/);
  assert.match(inbox, /notification\.kind === "FAVOURITE_AVAILABLE"/);
  assert.match(sessions, /initialTab = "recents"/);
  assert.match(sessions, /onTabChange\?\.\("favourites"\)/);
});
