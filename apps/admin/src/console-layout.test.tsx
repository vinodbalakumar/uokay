import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Overview, DataTable } from "./App";
import type { AdminSectionId } from "./access";

const props = { stats: { users: 12, activeCalls: 0, pendingReports: 3 }, loading: false, error: "", rows: [], visibleIds: new Set<AdminSectionId>(["overview", "users"]), onNavigate: () => undefined };
describe("enterprise console content", () => {
  it("renders actual zero and missing metrics distinctly and limits links to granted sections", () => {
    const html = renderToStaticMarkup(<Overview {...props} />);
    expect(html).toContain("<dd>12</dd>");
    expect(html).toContain("<dd>0</dd>");
    expect(html).toContain("Metric not returned");
    expect(html).toContain("Members");
    expect(html).not.toContain("Open safety queue");
    expect(html).not.toContain("Call lifecycle records and provider labels.");
  });
  it("does not show stale totals or activity after API failure", () => {
    const html = renderToStaticMarkup(<Overview {...props} error="Offline" rows={[{ title: "stale activity" }]} />);
    expect(html).toContain("Snapshot unavailable");
    expect(html).not.toContain("<dd>12</dd>");
    expect(html).not.toContain("stale activity");
  });
  it("renders safe table columns with accessible headers and excludes credential fields", () => {
    const html = renderToStaticMarkup(<DataTable rows={[{ nickname: "Synthetic member", status: "SUSPENDED", phoneMasked: "***0000", phoneE164: "never-display", refreshToken: "never-display", verificationCode: "never-display", accessToken: "never-display" }]} />);
    expect(html).toContain("Synthetic member");
    expect(html).toContain("account-suspended");
    expect(html).toContain('scope="col"');
    expect(html).not.toContain("never-display");
  });
});
