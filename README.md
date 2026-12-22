<h1 align="center">
    <img src="docs/sticker-club.svg" width="100%" alt="RabbitChat · Sticker Club" />
</h1>

<p align="center">
    <strong>Pick a sticker. Find your people. Go live when you both say yes.</strong>
</p>
<p align="center">
    <a href="#try-a-call">Try a call</a> &nbsp;·&nbsp;
    <a href="#inside-a-match">Inside a match</a> &nbsp;·&nbsp;
    <a href="docs/operations.md">Setup &amp; privacy</a> &nbsp;·&nbsp;
    <a href="https://github.com/hjnieuwenhuizen/rabbitchat/actions/workflows/check.yml">CI</a>
</p>

I built the first RabbitChat in 2020. Coming back to it, I wanted to fix the first ten seconds of a random video call. What do you say to someone you know nothing about?

In **Sticker Club**, two people who pick **Music** can start with _“Live gig or vinyl at home?”_ They can also tell RabbitChat what they want from the conversation. If one person wants a date and the other wants a friend, they stay in the queue.

> **18+ prototype** · Cloud matching is off by default. Local review uses self-declared ages. Keep it on your device and use fictional profiles.

## Try a call

With **Node.js 24** and a fresh checkout, run

```sh
npm ci
npm run review
```

Open [127.0.0.1:4181](http://127.0.0.1:4181/). No Firebase account, camera or second person required for solo mode.

1. **Try solo** → create a fictional adult card and save it. Select **Join call** to meet Biscuit.
2. **Card** → choose _A surprising talent_ and **Ask Biscuit**. Your own answer stays private until you share it.
3. **Play** → try _This or That_, then open **Chat** to see how your choices compare.

Two WebRTC endpoints run in the same tab. The animated rabbits supply video tracks and a scripted partner answers over the data channel. You can also [test the real camera flow in two tabs](docs/operations.md#local-review).

## Inside a match

| Stage         | What happens                                                                                                                                    | Code                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Search**    | Both sets of required filters must pass. Shared interests get you into the pool. Preferences rank candidates, with random selection among ties. | [Discovery](functions/src/discovery.ts)                |
| **Meet**      | Each person sees a small preview. The second acceptance unlocks the full cards and allows signaling.                                            | [Session transitions](functions/src/session.ts)        |
| **Talk**      | Video stays on. The mic is optional. Text, prompts and games travel over the peer data channel.                                                 | [WebRTC](src/peer.ts) · [Packets](src/conversation.ts) |
| **Reconnect** | Both people have 24 hours to choose **Keep in touch**. A one-sided choice stays private.                                                        | [Connections](functions/src/social.ts)                 |

### What if you hit Next while the last call is ending?

A delayed **Leave** could close the new call. Each search gets its own ID, each match gets a room, and each update gets a revision. The [client](src/useRoom.ts) ignores older revisions. The server can accept a cancellation before the match notification arrives, but only for the same search. [The regression test](tests/session.test.ts) exercises both sides of that race.

The [local server](scripts/review.ts) serializes requests in memory. The [Firebase adapter](functions/src/index.ts) runs the same transitions in Firestore transactions. Cloud calls use TURN relays, so video traffic carries a bandwidth cost.

## Working on the code

- `node --test tests/session.test.ts` exercises matching, consent, expiry, reporting and reconnects.
- `npm run format` applies four-space indentation to source files. CI checks formatting, runs the tests, type-checks the client and builds both targets.

## Cloud configuration and launch gates

The [operations guide](docs/operations.md#cloud-configuration-and-launch-gates) covers age verification, App Check, TURN, retention and moderation. Public matching needs staging tests and a process for reviewing reports and appeals.
