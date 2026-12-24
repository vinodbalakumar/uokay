import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AdvertiserAnalyticsSection } from "./AdvertiserAnalyticsSection";

const props = { token: "fixture-not-credential", loading: false, error: "", onRefresh: () => undefined, onPage: () => undefined };

describe("advertiser QA report presentation", () => {
  it("does not substitute fake data while analytics is disabled", () => {
    const html = renderToStaticMarkup(<AdvertiserAnalyticsSection {...props} report={{ enabled: false, testOnly: true, billingEnabled: false, items: [] }} />);
    expect(html).toContain("Ad analytics is disabled");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("Register internal QA fixture");
  });
  it("shows the truthful option to register metadata without populating views", () => {
    const html = renderToStaticMarkup(<AdvertiserAnalyticsSection {...props} report={{ enabled: true, testOnly: true, billingEnabled: false, items: [] }} />);
    expect(html).toContain("Register internal QA fixture");
    expect(html).not.toContain("<table");
  });
  it("renders only aggregate QA counts; never extra viewer or credential fields", () => {
    const report = { enabled: true, testOnly: true, billingEnabled: false, items: [{
      creativeId: "internal-id", advertiser: "Internal QA", campaign: "QA campaign", creative: "Approved video",
      attempts: 5, mediaRequests: 4, uniqueViewers: 3, completions: 2, timeQualifiedCompletions: 1,
      dropOffs: 1, pending: 1, noMediaAttempts: 1, completionsWithoutMedia: 1, verifiedBillableViews: 0,
      viewerName: "never-display-viewer", privateToken: "never-display-token",
    }] };
    const html = renderToStaticMarkup(<AdvertiserAnalyticsSection {...props} report={report} />);
    expect(html).toContain("Internal QA");
    expect(html).toContain("Approved video");
    expect(html).toContain("Unique viewers");
    expect(html).toContain("Verified billable");
    expect(html).toContain("<td>0</td>");
    expect(html).not.toContain("never-display-viewer");
    expect(html).not.toContain("never-display-token");
    expect(html).not.toContain("fixture-not-credential");
  });
});
