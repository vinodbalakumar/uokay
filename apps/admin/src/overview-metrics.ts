export const ADMIN_OVERVIEW_METRICS = [
  { key: "users", label: "Members", icon: "↗" },
  { key: "activeCalls", label: "Active calls", icon: "⌁" },
  { key: "pendingReports", label: "Pending reports", icon: "◇" },
  { key: "pendingCreators", label: "Pending creators", icon: "✳" },
  { key: "liveRooms", label: "Live rooms", icon: "◉" },
  { key: "ledgerEntries", label: "Ledger entries", icon: "◈" },
] as const;

export type AdminOverviewMetric = (typeof ADMIN_OVERVIEW_METRICS)[number] & {
  value: unknown;
};

export function getOverviewMetricCards(stats: Record<string, unknown>): AdminOverviewMetric[] {
  return ADMIN_OVERVIEW_METRICS.map((metric) => ({
    ...metric,
    value: stats[metric.key],
  }));
}
