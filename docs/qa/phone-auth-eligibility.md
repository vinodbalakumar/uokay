# Phone sign-in eligibility

Phone verification eligibility is enforced at the API boundary using the
validated E.164 number's parsed country, not the calling-code prefix or client
IP. The only eligible regions in this source are India (`IN`, `+91`) and the
actual United States (`US`, `+1`). Other North American Numbering Plan regions
such as Canada and Puerto Rico are rejected even though they share `+1`.
Unresolved `+1` numbers fail closed.

The mobile country picker contains only India and the United States. It checks
that a parsed number belongs to the selected region before requesting a code.
The server repeats the check before rate limiting, QA credential lookup, or
challenge creation. Existing exact-account development QA verification remains
unchanged for eligible numbers.

This repository has no real SMS delivery provider configured. Ordinary
non-QA OTP requests therefore remain unavailable; country eligibility does
not imply that an SMS was sent. Production startup still rejects the local OTP
adapter. The login screen states this and does not claim that a code will be
texted.

There is no Google sign-in SDK, client configuration, provider-token endpoint,
or server-side Google token verifier in this source. No Google sign-in button
is presented as available. A future implementation must validate Google's
signature and trusted keys, issuer, audience, expiry, nonce, and stable subject,
then link only through a verified provider identity without silently merging
or taking over an existing phone account. No credentials or provider setup
were added here.

Tests cover valid US and India numbers, an actual Canadian `+1` number, Puerto
Rico, invalid and mismatched values, and rejecting an unsupported number before
QA lookup or OTP challenge creation. No provider account, credentials, SMS,
database, or deployment was changed.
