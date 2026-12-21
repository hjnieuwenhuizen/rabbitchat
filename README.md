# RabbitChat · Sticker Club

Pick up to five illustrated interests. Meet a random guest who shares at least one. Both guests see their common stickers and decide whether to start a one-to-one WebRTC call.

## Review locally

Use Node 24. No cloud credentials are required.

```sh
npm ci
npm run review
```

Open [RabbitChat](http://127.0.0.1:4181/). The review server binds to loopback and uses an in-memory queue. Restart it after source changes.

- **Try solo** connects a second WebRTC peer in the same tab. The rabbit sends scripted messages and cycles through your stickers on **Next**. No other user joins.
- **Let’s hop in** opens your device preview. Open a second tab, pick at least one overlapping sticker, then join the queue in both tabs. Accept in one to test the consent gate. Accept in both to start. Keep the mics muted on a shared device to avoid feedback.
- **Next** closes the call, releases devices and queues you again. A pair cannot rematch for 60 seconds. Open a third tab to try an immediate new match.
- **Block or report** ends the call. Reports and blocks in local review are held in server memory. A reload creates a new guest identity.

Camera and mic start off. An animated rabbit supplies a video track when the camera is off. Chat uses a WebRTC data channel, with a maximum of 400 characters per message and 50 messages in UI memory. The application does not record media or store chat transcripts. A participant can still record their own screen.

## Implementation

The React client in `src/` uses the same session commands against the loopback server and the Firebase callable. The local transport polls for changes. The cloud transport subscribes to the user's own Firestore session and uses relay-only ICE. Direct connections are reserved for local testing and the in-tab practice partner.

`functions/src/session.ts` owns validation, matching, consent and signalling. A Firestore transaction claims both tickets and publishes a private session view for each user. The review server serializes the same transitions in memory. Attempt IDs reject stale commands. Revisions prevent delayed responses rolling the client back.

| Limit | Behavior |
| --- | --- |
| Queue | 45-second lease, renewed every 15 seconds |
| Matching | Random among eligible candidates, up to 24 waiting tickets per Firestore lookup |
| Consent | Both guests must accept within 45 seconds |
| Call | 15 minutes in the client, one SDP exchange per room |
| Cleanup | End clears SDP. Firestore TTL targets two minutes after expiry. Deletion is asynchronous. |

Run `node --test tests/session.test.ts` for the matcher spec. GitHub Actions checks client types, builds the Vite bundle and compiles the callable on Node 22.

## Firebase staging

Cloud matching defaults to disabled. Use an isolated staging project and restrict access to testers before enabling it.

1. Configure Firebase Authentication with anonymous sign-in, Firestore, Hosting and App Check with reCAPTCHA Enterprise. Register the web app and put its public settings in a local `.env.local` following `.env.example`. Setting the project ID selects cloud matching even in the review server.
2. Install the Functions dependencies with `npm ci --prefix functions`. Configure the Cloudflare TURN key ID and API token as Functions secrets named `TURN_KEY_ID` and `TURN_KEY_TOKEN`. Never put TURN secrets in Vite variables.
3. Use the Firebase CLI with an explicit staging project. Deploy the Firestore rules and indexes, verify TTL policies and wait for indexes. Build the client in CI and deploy Hosting and Functions. The function runs in europe-west1. Set the function parameter `MATCHING_ENABLED=true` only for a controlled test, then redeploy Functions. Setting it to false pauses new matches and credential issuance. Active media can continue.
4. Test App Check, cross-user read denial, concurrent joins, browser permission denial, relay-only calls across networks, lost connectivity and report handling before release.

## Limits before public access

- Guest identities reset on reload. Blocks cover the current guest IDs only. Add durable abuse prevention, an eligibility policy, report review and a retention policy for reports and blocks before opening the queue.
- TURN bandwidth, Firestore operations and callable usage incur costs. Configure quotas, alerts and application-level rate limits first. A three-instance cap and one short-lived TURN credential per participant per call do not cap spending.
- Firestore samples a bounded pool. High contention and many blocked candidates can delay matching. Measure contention and wait times before expanding the pool.
- Relay failures end the call. There is no automatic ICE restart. Call duration relies on the client and short-lived credentials. The local review server is for trusted tabs on one device only.
