import { describe, expect, it } from "vitest";
import { getOverviewMetricCards } from "./overview-metrics";

describe("admin overview metrics", () => {
  it("renders every metric returned by the admin overview API in a stable order", () => {
    const cards = getOverviewMetricCards({
      users: 17,
      activeCalls: 2,
      pendingReports: 4,
      pendingCreators: 3,
      liveRooms: 1,
      ledgerEntries: 29,
    });

    expect(cards.map(({ key }) => key)).toEqual([
      "users",
      "activeCalls",
      "pendingReports",
      "pendingCreators",
      "liveRooms",
      "ledgerEntries",
    ]);
    expect(cards.map(({ value }) => value)).toEqual([17, 2, 4, 3, 1, 29]);
  });

  it("preserves absent values so the view can label incomplete API data", () => {
    const cards = getOverviewMetricCards({ users: 0 });

    expect(cards).toHaveLength(6);
    expect(cards[0]).toMatchObject({ label: "Registered members", value: 0 });
    expect(cards.slice(1).every(({ value }) => value === undefined)).toBe(true);
  });
});
