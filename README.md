<h1 align="center">
    <img src="docs/sticker-club.svg" width="100%" alt="RabbitChat · Sticker Club" />
</h1>

<p align="center">
    <strong>Pick a sticker. Find your people. Go live when you both say yes.</strong>
</p>
<p align="center">
    <a href="https://rabbitchat-7a2b1.web.app/"><strong>Open RabbitChat ↗</strong></a> &nbsp;·&nbsp;
    <a href="#why-i-built-rabbitchat">The story</a> &nbsp;·&nbsp;
    <a href="#try-a-call">Try a call</a> &nbsp;·&nbsp;
    <a href="#inside-a-match">Inside a match</a> &nbsp;·&nbsp;
    <a href="docs/operations.md">Setup &amp; privacy</a> &nbsp;·&nbsp;
    <a href="https://github.com/hjnieuwenhuizen/rabbitchat/actions/workflows/check.yml">CI</a>
</p>

## Why I built RabbitChat

I started RabbitChat on **13 August 2020**, during the COVID-19 pandemic. I wanted to build an alternative to Omegle where people could say what they were looking for before the camera came on. It could be a friend, a date or just someone to talk music with.

The idea was **video roulette with filters**. You’d still meet someone at random, but you’d already have a reason to talk.

The first commit was on a Thursday. On Friday I started building video calls. By Sunday, 16 August, the filter screen had a heading and a single **Start** button. I tagged version 1.3.0 on 24 August. That first app ran on React, Redux, Node.js and Firebase.

In **December 2026**, I rebuilt RabbitChat from scratch as **Sticker Club**. Now two people who choose _Music_ and _Friendship_ can open with _“Live gig or vinyl at home?”_ If one chooses _Dating_ instead, they stay in the queue. Both get to see what they share before agreeing to a call.

> **Adults only** · Ages are self-declared. A live camera and both people’s consent are required for a call. Practice partners are available only in local development.

## Try a call

1. [Open RabbitChat](https://rabbitchat-7a2b1.web.app/), sign in with Google from **My card**, and confirm your age.
2. Choose up to five stickers, set your filters and select **Let’s hop in**. Start your camera and join the queue.
3. When someone compatible is waiting, review your shared stickers. Select **Join call** if you want to talk. Video starts once both of you accept.

The queue waits for another person who meets your criteria. If you’re trying it with a friend, use separate accounts, choose a common sticker and make sure both sets of filters agree.

## Run locally

For local development, use a fictional adult profile and keep the review server on your own device. With **Node.js 24** and a fresh checkout, run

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

The [operations guide](docs/operations.md#cloud-configuration-and-launch-gates) covers age declarations, App Check, TURN, retention and moderation. Public matching needs staging tests and a process for reviewing reports and appeals.
