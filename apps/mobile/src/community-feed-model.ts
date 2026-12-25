import type { CommunityMoment } from "@uokay/contracts";

export function groupCommunityStories(stories: readonly CommunityMoment[], now = Date.now()) {
  const groups = new Map<string, CommunityMoment[]>();
  for (const story of stories) {
    if (story.kind !== "STORY" || !story.expiresAt || !(Date.parse(story.expiresAt) > now)) continue;
    const group = groups.get(story.authorId);
    if (group) group.push(story); else groups.set(story.authorId, [story]);
  }
  return [...groups.entries()].map(([authorId, moments]) => ({ authorId, moments: moments.sort((a,b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt)) }));
}

export function mergeCommunityPosts(previous: readonly CommunityMoment[], page: readonly CommunityMoment[]) {
  const byId = new Map(previous.filter(item => item.kind === "POST").map(item => [item.id, item]));
  for (const post of page) if (post.kind === "POST") byId.set(post.id, post);
  return [...byId.values()].sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.id.localeCompare(a.id));
}

/** Follower-only captions and identifiers are never exported to third-party apps. */
export function communityShareMessage() {
  return "Discover Stories and Moments from people you follow on UOkay. https://vinodbalakumar.com";
}

export function communityErrorIsUnavailable(status: unknown) { return status === 403 || status === 404; }
