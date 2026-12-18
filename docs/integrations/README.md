# External integration status

| Integration | Purpose | Current status | Credentials / production gate |
|---|---|---|---|
| Agora | Audio/video media | Not configured; local call-state simulation only | No credentials; never claim real media calls |
| Cashfree | Indian payments | Not configured; payment adapter remains local | No merchant approval or credentials; real charges disabled |
| Google Play Billing | Android digital goods | Not configured | Store account and review required; real purchase flow disabled |
| Apple StoreKit | iOS digital goods | Not configured | Apple developer account/review required; real purchase flow disabled |
| Firebase | Push notifications and app services | Not configured | No project/service account; local notifications only if implemented |
| Object storage | Avatar/media storage | Not configured | No bucket/credentials; don't store user media in public directories |
| Email/SMS | OTP and support | Local OTP adapter only | No provider credentials or outbound delivery |

No third-party integration has been verified in a live sandbox. Package versions and data flows must be recorded once an adapter is selected.
