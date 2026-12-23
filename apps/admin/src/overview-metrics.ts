import type { IconName } from "./Icon";

export const ADMIN_OVERVIEW_METRICS = [
  { key: "users", label: "Registered members", icon: "users" },
  { key: "activeCalls", label: "Active calls", icon: "calls" },
  { key: "pendingReports", label: "Reports to review", icon: "reports" },
  { key: "pendingCreators", label: "Creator applications", icon: "creators" },
  { key: "liveRooms", label: "Live rooms", icon: "rooms" },
  { key: "ledgerEntries", label: "Demo ledger entries", icon: "finance" },
] as const;

export type AdminOverviewMetric = Omit<(typeof ADMIN_OVERVIEW_METRICS)[number], "icon"> & {
  icon: IconName;
  value: unknown;
};

export function getOverviewMetricCards(stats: Record<string, unknown>): AdminOverviewMetric[] {
  return ADMIN_OVERVIEW_METRICS.map((metric) => ({
    ...metric,
    value: stats[metric.key],
  }));
}