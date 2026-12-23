export interface FeedCard {
  id: string;
  creatorId: string;
  kind: "FREE" | "PREMIUM" | "STORY";
  priceUCoins: 0 | 5;
  locked: boolean;
}
export interface FeedPage {
  stories: FeedCard[];
  posts: FeedCard[];
}
export interface FeedQaSubmission {
  kind: FeedCard["kind"];
  rights: true;
  consent: true;
}
