/** Real, follower-scoped text Moments; no synthetic fixtures or premium media. */
export type CommunityMomentKind = "STORY" | "POST";
export type CommunityMomentStatus = "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";
export interface CommunityMoment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  kind: CommunityMomentKind;
  body: string;
  createdAt: string;
  publishedAt: string;
  expiresAt: string | null;
  likeCount: number;
  liked: boolean;
}
export interface CommunityOwnMoment {
  id: string;
  kind: CommunityMomentKind;
  body: string;
  status: CommunityMomentStatus;
  createdAt: string;
}
export interface CommunityFeedPage {
  stories: CommunityMoment[];
  posts: CommunityMoment[];
  submissions: CommunityOwnMoment[];
  nextCursor: string | null;
}
export interface CommunityMomentSubmission {
  kind: CommunityMomentKind;
  body: string;
  consent: true;
}
export interface CommunityMomentLike {
  liked: boolean;
  likeCount: number;
}
