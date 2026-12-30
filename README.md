<!-- show-video -->

<p>
  <img alt="One show on the stage. A face down deck deals a spread of 26 cards on green felt, the visitor says yes and a black Yes chip lands on the cards. The cards gather, a second spread gets a red No chip, then the chosen card lifts off the table and turns over: the Queen of Hearts. Under the table the voice strip shows the magician in ivory above a hairline and the visitor in red below it." src="./docs/media/show.svg" width="100%">
</p>

**AI Voice Magician** is a card trick performed by a voice. Think of any card, say yes or no to a few spreads, and the magician names it. The magician listens through the OpenAI Realtime model and speaks with an ElevenLabs voice, on LiveKit, but a small, fully tested engine picks every spread and names the card.

The engine decides, the model performs.

## How the trick works

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/trick-dark.svg">
  <img alt="How the trick reads one card, animated. Spreads 1 to 6 each ask about one bit of the card's secret position, and each yes or no rules out about half the cards: 52, 26, 13, 6, 3, 2, 1. Yes on spreads 1, 3 and 6 adds up to 37, the Queen of Hearts in this show. Spread 7 checks the first six. When it disagrees, locate spreads 8, 9 and 10 point at the wrong answer and spread 11 checks them." src="./docs/media/trick.svg" width="100%">
</picture>
</p>

Every card gets a secret position from 0 to 51, new in every show, and the engine shuffles the order of every spread, so the layout never hints at the code. A clean show takes 7 spreads, a show with one slip takes 11. A wrong answer during spreads 8 to 11 is caught too, and the magician offers one fresh attempt instead of guessing. The full guarantees are in [packages/trick/README.md](packages/trick/README.md).

## Architecture

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/architecture-dark.svg">
  <img alt="Architecture of one show. The stage calls POST /shows on the API, which stores the show in PostgreSQL, dispatches the magician by name and returns a LiveKit token. Stage and magician join one LiveKit room, with audio both ways and stage events on the data topic stage. The OpenAI realtime model hears the visitor, takes turns and calls record_answer, and answers in text that ElevenLabs speaks with eleven_v3_conversational, flash v2.5 behind it. The trick session asks the engine for the next spread or the card, publishes stage events and reports events to the API with a shared secret." src="./docs/media/architecture.svg" width="100%">
</picture>
</p>

A pnpm and Turborepo monorepo, TypeScript everywhere.

- **apps/web** is the stage, in Next.js. It joins the room, plays the voice and animates every spread and the reveal from stage events.
- **apps/api** is NestJS with Prisma and PostgreSQL. It creates the show, mints the LiveKit token, dispatches the magician and serves `/stats` and `/health`.
- **apps/agent** is the magician, on LiveKit Agents for Node.js. Five tools drive a `TrickSession` that talks to the engine.
- **packages/trick** is the engine. Pure TypeScript with no I/O, and the only code that builds a spread or names a card.
- **packages/contracts** holds the zod schemas the three apps share.

## Run it locally

You need Docker, a LiveKit Cloud project, an OpenAI API key and an ElevenLabs API key.

```sh
cp .env.example .env      # fill in the LiveKit, OpenAI and ElevenLabs keys and AGENT_SECRET
docker compose up --build
```

The stage is on http://localhost:3000 and the api on http://localhost:4000. `AGENT_SECRET` is any long random string, for example from `openssl rand -hex 32`. `ELEVEN_VOICE_ID` and `ELEVEN_MODEL` are optional: without them the magician speaks as Brian on `eleven_v3_conversational`, with `eleven_flash_v2_5` behind it. Without keys the stack still comes up, and the magician says what is missing.

<details>
<summary>Working on the code</summary>

<br>

Use Node 22 and pnpm 10. Add `DATABASE_URL=postgresql://magician:magician@localhost:54330/magician` and `API_URL=http://localhost:4000` to `.env`, then:

```sh
pnpm install
docker compose up -d postgres
pnpm turbo run build --filter=@magician/trick --filter=@magician/contracts
pnpm --filter api exec prisma migrate deploy
pnpm --filter api start:dev    # api on 4000
pnpm --filter agent dev        # the magician
pnpm --filter web dev          # stage on 3000
```

Run the last three in their own terminals.

</details>

## Kubernetes

`pnpm k8s:up` builds the images, loads them into a local kind cluster and applies the kustomize manifests. Setup, hardening and how the keys reach the cluster are in [deploy/k8s/README.md](deploy/k8s/README.md).

## Tests

`pnpm test` runs 234 unit tests: 22 for the engine, 8 for the contracts, 10 for the api, 147 for the magician and 47 for the stage. The engine's tests are exhaustive: every card through an honest show, through a slip at each of the first seven spreads, and through every slip combined with a slip during recovery.

`pnpm --filter api test:e2e` runs 24 end to end tests that boot the real NestJS app against PostgreSQL, with LiveKit behind a fake gateway. GitHub Actions runs typecheck, lint, both suites, the build, every Docker image and a strict kubeconform check of the manifests on every push.

## Design decisions

<details>
<summary><b>The engine decides, the model performs.</b></summary>

<br>

The model never sees the deck. Its tools return facts as JSON, such as `{"status":"cards_on_table","step":3,"looksLeft":4,"recovering":false,"heard":"no","react":"Not there, huh? Sneaky card.","present":"Have a good look at this lot."}`, and only at the reveal the name of the card. The facts speak of cards on the table, never of the trick's own terms, so the magician never echoes them. Each result carries a fresh reaction and a fresh way to present the next cards, so the persona asks "is your card here?" in new words every time while an answer still means the same thing.

</details>

<details>
<summary><b>An answer is what the visitor said.</b></summary>

<br>

The visitor is transcribed in English only. `record_answer` records nothing unless the visitor's own latest words hold a clear English yes or no: noise, another language or an off topic remark comes back as `answer_not_recorded` with the words heard, and the magician asks again. The check waits briefly for a transcript still in flight, since the model often calls the tool just before it lands.

</details>

<details>
<summary><b>The visitor sees what was heard.</b></summary>

<br>

A misheard yes or no is the one mistake the engine cannot see, so every recorded answer sets a Yes or No chip on the spread for a beat. The agent logs every answer and every line of the show, and because the engine is pure, `pnpm replay-show <seed> <card> --answers yynyynn` replays a show from its seed and traces a wrong reveal to the answer that went wrong.

</details>

<details>
<summary><b>The first word comes first.</b></summary>

<br>

The opening line is fixed copy, so it goes straight to the voice the moment the microphone is up, while the realtime connection opens alongside. The ElevenLabs connection opens while the room connects, the worker keeps a warm job process, and every show logs `first audio N ms after the job started`. Semantic turn detection runs at high eagerness and the visitor's voice cuts the magician off at once.

</details>

<details>
<summary><b>The card is named, then it flips.</b></summary>

<br>

The tool that reveals the card only hands the name to the model. The card goes on screen once the speech that names it has finished playing, so the stage never spoils the line.

</details>

<details>
<summary><b>One show, one room, one magician.</b></summary>

<br>

The magician registers with LiveKit under the name `magician`, so it never joins a room on its own. The api dispatches it to the room of one show, with the show id and the seed as metadata, and the seed never reaches the browser.

</details>

<details>
<summary><b>Every show ends, and every show is capped.</b></summary>

<br>

A confirmed card, a second failed attempt or a visitor who asks to stop all end the same way: a short goodbye, then the magician leaves the room. A show also ends after 6 minutes, or after 45 seconds of silence, a "still there?" and 30 more seconds; every limit sits in `apps/agent/src/limits.ts`. The api allows 5 new shows per minute per address, visitor tokens expire after 10 minutes, and a show still marked started after 10 minutes is marked abandoned.

</details>

<details>
<summary><b>Ports, so the session is tested without LiveKit.</b></summary>

<br>

`TrickSession` depends on a stage port, a report port and a host port, not on LiveKit. Its tests play whole shows against fakes and fake timers, including tool calls fired at the same time, a fresh attempt, the reveal waiting for its line and a stage or api that fails. The api keeps LiveKit behind a gateway too, and starts without it: `/health` answers and `POST /shows` returns 502 with one log line naming the missing variables.

</details>
