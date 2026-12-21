export type ReleaseNotePlatform = "IOS" | "ANDROID";
export type ReleaseNote = {
  platform: ReleaseNotePlatform;
  appVersion: string;
  buildId: string;
  releasedAt: string;
  fixes: readonly string[];
  improvements: readonly string[];
};

export function releaseNotesPath(platform: ReleaseNotePlatform): string {
  return "/api/v1/release-notes?platform=" + encodeURIComponent(platform) + "&limit=20";
}
