# FRND feature parity research

**Updated:** 2026-12-12
**Status:** Public-source snapshot; UOkay implementation is in progress.

This document records publicly described FRND features as product references only. UOkay will use original branding, content, interaction details, and implementation. It will not copy FRND assets, source code, or private APIs.

| Feature ID | Publicly described FRND feature | Reference source | UOkay feature / screen IDs | Implementation status | Verification status | Differences / notes |
|---|---|---|---|---|---|---|
| FRND-01 | One-to-one audio/video connections, matched around language | [FRND home](https://www.frnd.app/), [About](https://www.frnd.app/about) | Audio/video match flow; mobile screens | In progress | Not verified yet | UOkay matching rules remain independently designed. |
| FRND-02 | Icebreaker prompts (“Guess Me”) during conversations | [About](https://www.frnd.app/about) | Device-only prompt deck | Implemented locally | Unit tests pass; web build pending visual review | UOkay-owned prompts; not shared with another room participant. |
| FRND-03 | Social games during calls, including Cricket, Bottle Shoot, Blazing Blades, and Ludo | [About](https://www.frnd.app/about) | Five-round room trivia | Partial local simulation | Authenticated two-account HTTP flow passes; mobile UI visual review pending | Original fixed trivia catalog and balanced teams; no voice media, cash betting, or prizes. |
| FRND-04 | Damsharas: host-led charades for two teams, with a host/chaperone | [FRND home](https://www.frnd.app/), [About](https://www.frnd.app/about) | Group game feature | Planned | Not verified | UOkay will build an original game and avoid protected branding. |
| FRND-05 | FRND Making Rooms: RJ-led audio rooms with up to six people live on air, listeners, speaking waitlist, chat, and gifts | [About](https://www.frnd.app/about) | Local rooms, host controls, member-only text chat, host-reviewed speaker queue, trivia, and demo-credit gifts | Partial local simulation | Room lifecycle, chat, speaker approval, and gift transfers pass local HTTP smoke; mobile UI visual review pending | Creator applications exist, but no creator-specific room controls or audio transport. Exact operating rules beyond public descriptions are unavailable. |
| FRND-06 | FRND Radio with open-mic participation | [FRND home](https://www.frnd.app/), [Support/timeline](https://www.frnd.app/support) | Live audio room variant | Planned | Not verified | UOkay room categories and moderation are independent. |
| FRND-07 | Celeb Connect enables direct calls with followed creators | [About](https://www.frnd.app/about) | Local creator application and admin review | Partial local workflow | Application lifecycle and admin approval are covered by local HTTP smoke when local admin credentials are configured | Creator calls, profiles, availability, identity verification, and compensation are not implemented. |
| FRND-08 | Text chat and virtual gifts | [Google Play listing](https://play.google.com/store/apps/details?id=com.dating.for.all), [Support/timeline](https://www.frnd.app/support) | Room messaging plus atomic, idempotent gifts using demo credits | Partial local simulation | Room chat and gift transfer local HTTP smoke coverage; visual review pending | Demo credits have no cash value; no payments or payouts are enabled. |
| FRND-09 | Coins support premium features, calls, gifts, and room access | [FRND packages](https://frnd.app/packages) | One-time DEMO_UCOINS local grant and ledger-backed room gifts | Partial local simulation | Grant replay and balanced sender/recipient gift ledger checked by local HTTP smoke | No purchase, redemption, cash value, or payout. No FRND prices, commissions, or payout rules are inferred or copied. |
| FRND-10 | Verified profiles, reporting, community guidelines, and a dedicated safety team | [FRND home](https://www.frnd.app/), [Support](https://frnd.app/support) | Report/block and moderation | Planned | Not verified | UOkay requires its own operational policy and human review process. |
| FRND-11 | Face blurring during video calls is publicly described as AI moderation | [FRND support/timeline](https://www.frnd.app/support) | Video safety controls | Planned | Not verified | UOkay must not claim equivalent detection until measured and device-verified. |
| FRND-12 | An AI companion is described for users who want conversation when others are unavailable | [FRND support/timeline](https://frnd.app/support) | Optional future companion | Planned | Not verified | Not in the first vertical slice; safety and disclosure requirements remain open. |

## Verified public facts

- FRND publicly describes one-to-one audio/video, chat, group rooms, radio, creator calls, gifts, and games.
- Its site currently gives conflicting language-count claims: the home page lists 10 Indian languages in one section and its FAQ says 14. UOkay will not use either number as a completeness target without an authoritative, consistent reference.
- The Google Play listing is a mutable third-party store page and is used only as evidence that chat, games, gifts, rooms, and RJ hosting are publicly advertised.
- The FRND privacy policy describes recording/transcription of some audio conversations. UOkay's requirements explicitly prohibit call recording and automatic transcription; this behavior will not be replicated.

## Unknown or inferred

Specific call pricing, creator commissions, matching/ranking algorithms, private API behavior, dispute/refund rules, and detailed moderator workflows are not established by the public sources reviewed. No claims about those rules are made here.
