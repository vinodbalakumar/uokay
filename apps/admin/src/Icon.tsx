export type IconName =
  | "overview" | "users" | "creators" | "reports" | "calls" | "rooms"
  | "finance" | "spin" | "audit" | "contact" | "deletions" | "qa-codes"
  | "settings" | "release-notes" | "search" | "bell" | "sun" | "moon"
  | "monitor" | "chevron" | "arrow-right" | "refresh" | "menu" | "close"
  | "shield" | "clock" | "activity" | "sparkles" | "lock" | "external";

const paths: Record<IconName, string[]> = {
  overview: ["M3 10.5 12 3l9 7.5", "M5 9v11h14V9", "M9 20v-6h6v6"],
  users: ["M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8", "M20 8v6", "M23 11h-6"],
  creators: ["m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z", "m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14Z"],
  reports: ["M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z", "M12 8v4", "M12 16h.01"],
  calls: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z"],
  rooms: ["M3 10a9 9 0 0 1 18 0", "M6 10a6 6 0 0 1 12 0", "M9 10a3 3 0 0 1 6 0", "M12 10v10", "M9 20h6"],
  finance: ["M3 7h16a2 2 0 0 1 2 2v10H5a2 2 0 0 1-2-2V7Z", "M3 7V5a2 2 0 0 1 2-2h12", "M16 13h5", "M16 13h.01"],
  spin: ["M12 3v2", "M12 19v2", "m4.2 4.2 1.4 1.4", "m18.4 18.4 1.4 1.4", "M3 12h2", "M19 12h2", "m4.2 19.8 1.4-1.4", "m18.4 5.6 1.4-1.4", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"],
  audit: ["M8 4H6a2 2 0 0 0-2 2v14h16V6a2 2 0 0 0-2-2h-2", "M9 4a3 3 0 0 1 6 0v2H9V4Z", "M8 12h8", "M8 16h5"],
  contact: ["M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z", "m22 7-10 7L2 7"],
  deletions: ["M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8", "m17 9 5 5", "m22 9-5 5"],
  "qa-codes": ["M21 2 19 4", "M11 12a4 4 0 1 1-5.7-5.7A4 4 0 0 1 11 12Z", "m13 10 9 9-3 3-9-9", "m16 13 2-2"],
  settings: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 3-.2-.1a1.7 1.7 0 0 0-1.8.6l-.1.2h-3.5l-.1-.2a1.7 1.7 0 0 0-1.8-.6l-.2.1-1.7-3 .1-.1a1.7 1.7 0 0 0 .3-1.9l-.1-.2-3.1-.8v-3.5l3.1-.8.1-.2a1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.7-3 .2.1a1.7 1.7 0 0 0 1.8-.6l.1-.2H16l.1.2a1.7 1.7 0 0 0 1.8.6l.2-.1 1.7 3-.1.1a1.7 1.7 0 0 0-.3 1.9l.1.2 3.1.8v3.5l-3.1.8-.1.2Z"],
  "release-notes": ["M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z", "M14 3v5h5", "M9 13h6", "M9 17h6"],
  search: ["M20 20l-4.2-4.2", "M10.8 17a6.2 6.2 0 1 0 0-12.4 6.2 6.2 0 0 0 0 12.4Z"],
  bell: ["M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9", "M10 21h4"],
  sun: ["M12 3v2", "M12 19v2", "m5.6 5.6 1.4 1.4", "m17 17 1.4 1.4", "M3 12h2", "M19 12h2", "m5.6 18.4 1.4-1.4", "m17 7 1.4-1.4", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"],
  moon: ["M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z"],
  monitor: ["M3 4h18v13H3z", "M8 21h8", "M12 17v4"],
  chevron: ["m8 10 4 4 4-4"],
  "arrow-right": ["M5 12h14", "m13 6 6 6-6 6"],
  refresh: ["M20 7v5h-5", "M4 17v-5h5", "M5.6 9A7 7 0 0 1 18 6l2 2", "M4 16l2 2a7 7 0 0 0 12.4-3"],
  menu: ["M4 6h16", "M4 12h16", "M4 18h16"],
  close: ["m6 6 12 12", "m18 6-12 12"],
  shield: ["M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z", "m9 12 2 2 4-4"],
  clock: ["M12 8v4l3 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"],
  activity: ["M3 12h4l3-8 4 16 3-8h4"],
  sparkles: ["m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z", "m19 14 1 2.5 2.5 1-2.5 1L19 21l-1-2.5-2.5-1 2.5-1 1-2.5Z"],
  lock: ["M5 11h14v10H5z", "M8 11V7a4 4 0 1 1 8 0v4", "M12 15v2"],
  external: ["M14 3h7v7", "M10 14 21 3", "M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"],
};

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className} aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    {paths[name].map((d, index) => <path d={d} key={`${name}-${index}`} />)}
  </svg>;
}
