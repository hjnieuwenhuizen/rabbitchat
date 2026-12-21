# RabbitChat

Pick a few interests and meet someone at random who shares one of them. RabbitChat shows you the common ground before either camera goes live.

**Status** — Architecture proposal. This repository starts from scratch. There is no running service yet.

## The first call

1. Pick one to five topics from a shared list. Preview your microphone and camera locally.
2. Join the queue. If you picked climbing and jazz, a climber or a jazz fan is eligible. Someone with neither interest is not.
3. See the shared topic and choose whether to connect. Media starts only after both people accept.
4. Select **Next** to end the call and search again. **Leave** stops the search and releases the camera and microphone. Blocking and reporting are available throughout the call.

An empty queue stays honest. Offer to edit interests or leave. Never silently widen the search to unrelated people. The first demo uses a controlled pool of testers and the same random matcher intended for launch.

## Proposed architecture

```text
 React client A                                      React client B
      │                                                    │
      ├──── callable functions · queue, consent, Next ─────┤
      ├──── Firestore · private status and signalling ──────┤
      │                                                    │
      └──────────── WebRTC media via TURN ─────────────────┘
```

| Component | Responsibility |
| --- | --- |
| React, TypeScript and Vite on Firebase Hosting | Static client, device preview, call controls and a typed session state machine |
| Firebase Authentication and App Check | Identify a session and check app requests. Anonymous identities are suitable for controlled testing. |
| TypeScript on Cloud Functions for Firebase | Validate input, enforce limits, match participants, handle consent and issue short-lived relay credentials |
| Cloud Firestore | Store queue leases, assignments, blocks and room state. Exchange offers, answers and batched ICE candidates between room members. |
| WebRTC and managed TURN | Carry audio and video. Relay-only mode keeps strangers from receiving each other's direct network addresses. |
| Vitest and Firebase Emulator Suite | Exercise pairing, cancellation, concurrent calls and database rules locally |

Keep the matcher independent of Firebase. A callable function validates a request and passes it to the matching service. A Firestore adapter owns transactions. On the client, a controller coordinates the state machine, room subscriptions and browser media APIs.

## Matching without double bookings

- Keep one active ticket per user with a unique attempt ID, normalized interest IDs and an expiry time. Only the backend can read the queue or create matches.
- Look up a bounded set of waiting tickets with overlapping interests. Exclude the caller, expired tickets, blocks in either direction and recent pairings. Pick randomly among eligible tickets, giving longer waits priority as the pool grows.
- In one [Firestore transaction](https://firebase.google.com/docs/firestore/manage-data/transactions), recheck both tickets and their attempt IDs, claim them and assign a single room to both users. If another request wins, retry against fresh candidates.
- Listen only to the caller's assignment and current room. Renew a waiting lease with backoff and retry matching so simultaneous arrivals cannot strand each other. Stop on cancellation or timeout.
- Scope consent, signalling and leave events to the current room and attempt. A delayed **Next** from a previous call must never close a new one.

## Privacy and release gates

Deny database access by default. Clients can read their own assignments. Only accepted room members can exchange signalling data, and each can write only their own messages. Check expiry on access and remove stale data separately. Do not record media or log raw signalling payloads.

Before opening the queue to strangers, define age eligibility, test abuse controls and establish a reporting and moderation process. A guest can reset an anonymous identity, so a UID block alone is insufficient. Stop a call immediately on block or report.

Test simultaneous joins, one-sided acceptance, dropped connections, duplicate requests, camera denial, a failed relay and attempts to read another room. Use a separate Firebase project for any deployment.

## Cost model

Start locally in the emulators. For deployment, use [Firebase Blaze](https://firebase.google.com/docs/functions/get-started) with zero minimum function instances, bounded concurrency and a maximum instance count. Expect occasional cold starts. Keep [Firestore reads](https://firebase.google.com/docs/firestore/pricing) proportional to active searches and calls.

Relay-only video trades bandwidth for peer privacy. Start with modest video resolution, limit call duration and issue [TURN credentials](https://developers.cloudflare.com/realtime/turn/) only to accepted participants. Keep provider secrets server-side. Track relay bytes per call minute, queue reads per match and failed connections.

Configure [billing alerts](https://cloud.google.com/billing/docs/how-to/budgets) before deployment. Alerts alone do not stop spending. Enforce request limits and provide a server-side switch to pause new matches and relay credentials if usage spikes.
