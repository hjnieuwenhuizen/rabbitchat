# Running RabbitChat

[Back to RabbitChat](../README.md)

## Local review

Use Node 24 and run the following commands.

```sh
npm ci
npm run review
```

Open [RabbitChat](http://127.0.0.1:4181/). The server binds to loopback. Restart it after source changes.

1. Open **My card**. Use a fictional adult profile. Local age entry only exercises validation and does not verify anyone. The local review must stay on your device.
2. Pick one to five stickers. Open **Filters** to set an intention, an age range and required or preferred criteria. Saved searches include the selected stickers. Settings, private answers and local guest identity last for the browser tab. The theme persists on this device.
3. **Try solo** connects two animated WebRTC video streams in the same tab. The scripted partner responds to messages, games and sticker requests. Practice never enters the queue or creates connections.
4. For a real local call, open separate tabs with compatible profiles and at least one overlapping sticker. Choose **Let’s hop in**, start both cameras, join the queue, then accept in both tabs. Some devices allow only one tab to capture the camera. Keep mics muted on a shared device.
5. During the call, **Chat** sends text. **Card** shows the complete shared profile, private vibe check, common interests and sticker requests. **Play** includes prompts, This or That and Two Truths and a Lie. A private answer is sent only when its author shares it. A game choice is hidden by the UI until both pick, but is transmitted immediately.
6. **Next** drops the current peer and starts another search with the camera preview active and mic off. **Leave** releases devices. **Keep in touch** unlocks follow-up messaging only when both choose it within 24 hours. Both participants select **Video call** from the same connection to reconnect. Reports and blocks are available during a call and from Connections.

Local matching, messages, blocks and reports are in memory and reset when the server stops. A fresh guest tab can bypass local blocks. This mode is for trusted testing only.

## Matching and storage

The React client and the Node review server share the session contracts with Firebase Functions. The local server serializes transitions. The cloud adapter uses Firestore transactions and a private session listener per account. Cloud calls use relay-only ICE.

- Random matches require a common sticker, compatible intent, both age ranges and every required filter. Dating requires both users to choose Dating. Surprise me covers non-dating modes. Country and language use case-insensitive exact matches. The server randomly chooses among the highest preference scores in a bounded set of 24 candidates.
- An active ticket has a 45-second lease renewed every 15 seconds. Matches have 45 seconds for mutual consent. Calls have a 15-minute client limit. A recent match is excluded from the random pool for 60 seconds.
- Only an alias, age, gender, pronouns, mutual interests and agreed intention appear before consent. Full profiles become available upon mutual acceptance. Filter preferences and private sticker drafts are omitted from the paired profile.
- In-call text uses the peer data channel. Each client retains 50 events in memory. RabbitChat does not record video. Participants can independently record a screen or send a virtual camera feed.
- Cloud profiles persist under the authenticated account. Recent encounter records expire after 24 hours without mutual opt-in. The UI shows the 40 most recently active records. Connected conversations retain the last 30 follow-up messages per participant copy in Firestore. These are distinct from the in-call chat.
- Session and ticket TTLs target two minutes after expiry. Deletion is asynchronous. Firestore rules deny client writes and restrict session reads to the owner. Contact access runs through the callable.

Run the focused matcher spec with `node --test tests/session.test.ts`. The repository workflow handles broader type checks and builds.

## Cloud configuration and launch gates

Cloud matching defaults to disabled. This repository does not provision infrastructure, enable billing or supply credentials.

- Use separate Firebase projects for staging and production. Each needs Google sign-in, authorized domains, Firestore, Hosting and App Check with reCAPTCHA Enterprise. When reusing a project, review the existing rules and clients before replacing them.
- For a push build, download the GitHub Actions artifact for the exact commit. It contains `dist/` and `functions/lib/`. Firebase Hosting supplies the web app settings through `/__/firebase/init.json`. Add `dist/app-check.json` with `{"siteKey":"<public reCAPTCHA Enterprise site key>"}` before deploying Hosting. Keep provider secrets out of both files.
- To connect a local build to a staging project, copy [`.env.example`](../.env.example) to an ignored local environment file and fill all four public settings. A project ID selects the cloud transport and disables solo practice.
- Use Functions secrets `TURN_KEY_ID` and `TURN_KEY_TOKEN` for the Cloudflare TURN key ID and secret. Keep these in Secret Manager. Never use Vite variables for server secrets.
- A Google account and an explicit 18+ declaration are required for matching. The server accepts ages 18–120, checks joins against the saved age, and requires a fresh declaration after 365 days. Ordinary card edits cannot change the age or extend that deadline. No ID, selfie or birth date is collected. Someone can still lie about their age or create another account.
- Deploy rules and indexes, verify TTL policies, and deploy the client and Functions from CI with an explicit project. The function runs in europe-west1 on Node 22. Enable the parameter `MATCHING_ENABLED` only in a controlled environment after configuring the providers. Pausing matching prevents new credentials but cannot disconnect an established peer connection.
- A suspected-underage report suspends future matching for the reported account. Establish human review, appeal, abuse prevention, retention and deletion workflows before public access. An unreviewed report can be false. Add rate limits, budget controls and safeguards against repeat signups. No automatic media moderation is provided.
- Before public launch, exercise age declarations, rules, App Check, simultaneous joins, relay failures, physical camera loss and cross-network calls in staging. Assess jurisdiction-specific obligations and provider eligibility. Local synthetic tests cannot establish production safety.

## Maintenance

Use the separate configuration to stop client access and replace the app with the static maintenance page. From the repository root, run the following with the intended project ID.

```sh
firebase deploy --project "$PROJECT_ID" --config firebase.maintenance.json --only firestore:rules
firebase deploy --project "$PROJECT_ID" --config firebase.maintenance.json --only hosting
```

The rules deny all Firestore client reads and writes. They do not disable Admin SDK access or terminate established calls. If Functions are already deployed, also pause matching. The maintenance page uses the local artwork and requests no device access. Keep maintenance active until the production configuration and real calls have been tested. Restore the normal rules and Hosting together using `firebase.json` when ready.
