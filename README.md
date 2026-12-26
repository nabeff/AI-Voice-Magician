<!-- show-video -->

<img alt="The stage before a show: the title, a face down deck on green felt and a Begin button." src="./docs/media/stage.png" width="100%">

<br>

**AI Voice Magician** is a card trick performed by a voice. You open the stage, press Begin, and the magician greets you: "Hello, visitor or stranger. Since you ran this, you are probably wondering what this is about." You think of any card. The stage fans out spreads of cards, you say yes or no out loud, and the magician names your card. The magician listens through the OpenAI Realtime model and speaks with an ElevenLabs voice, on LiveKit, but the card is never its call. A small, fully tested engine picks every spread and names the card. The engine decides, the model performs.

## How the trick works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/trick-dark.svg">
  <img alt="How the trick reads one card. Spreads 1 to 6 each ask about one bit of the card's secret position. Yes on spreads 1, 3 and 6 adds up to 37, the Queen of Hearts in this show. Spread 7 checks the first six. When it disagrees, locate spreads 8, 9 and 10 point at the wrong answer and spread 11 checks them." src="./docs/media/trick.svg" width="100%">
</picture>

Every show gives each card a secret position from 0 to 51, different in every show. Each spread is one yes or no question, so each answer is one bit. Spreads 1 to 6 ask about the six bits of the position and hold 20 to 26 cards each. Six answers spell the position, and 64 codes are enough for 52 cards.

Spread 7 is a parity check. It holds every card that sits in an odd number of the first six spreads, so one wrong answer makes it disagree. When it does, the show simply carries on with three locate spreads, and the visitor never knows. Each one covers a different group of the first seven answers, and the ones that disagree spell the position of the wrong answer. A fourth spread checks the three locate answers before the engine flips the wrong one. A clean show takes 7 spreads. A show with one slip takes 11.

What the engine guarantees, in the words of [packages/trick/README.md](packages/trick/README.md): one wrong answer among the first seven is always found and fixed. A wrong answer during spreads 8 to 11 is always caught, and the engine gives up instead of guessing, so the magician bows out and offers one fresh attempt. Two wrong answers among the first seven can go unnoticed, which is the limit of any single error code.

The engine shuffles the order of every spread, so the layout never hints at the code. On the stage a spread looks like this:

<img alt="A spread on the stage: 26 playing cards fanned in two curved rows on green felt, labelled Spread 1." src="./docs/media/spread.png" width="100%">

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/architecture-dark.svg">
  <img alt="Architecture of one show. The stage calls POST /shows on the API, which stores the show in PostgreSQL, dispatches the magician by name and returns a LiveKit token. Stage and magician join one LiveKit room, with audio both ways and stage events on the data topic stage. The realtime model hears the answer and calls record_answer, ElevenLabs speaks its replies, the trick session asks the engine for the next spread or the card, publishes stage events and reports events to the API with a shared secret." src="./docs/media/architecture.svg" width="100%">
</picture>

A pnpm and Turborepo monorepo, TypeScript everywhere.

- **apps/web** is the stage, in Next.js. It calls `POST /shows`, joins the LiveKit room with the token, plays the magician's voice and animates every spread and the reveal from stage events.
- **apps/api** is NestJS with Prisma and PostgreSQL. `POST /shows` creates the show, mints a LiveKit token for its room and dispatches the magician. It also serves `GET /shows/:id`, `GET /stats` (shows performed and how often the revealed card was confirmed), `GET /health` and `POST /internal/shows/:id/events` for the magician.
- **apps/agent** is the magician, on LiveKit Agents for Node.js. The OpenAI Realtime model listens, takes turns and calls the tools, and answers in text that ElevenLabs v3 conversational speaks, laughing or whispering on cue. Five tools (`begin_trick`, `record_answer`, `repeat_spread`, `confirm_reveal`, `stop_show`) drive a `TrickSession` that talks to the engine, publishes stage events on the `stage` topic, reports every answer and the outcome to the api, and ends the show.
- **packages/trick** is the engine. Pure TypeScript with no I/O, and the only code that builds a spread or names a card.
- **packages/contracts** holds the zod schemas for the show response, the dispatch metadata, stage events and agent events, shared by all three apps.

## Design decisions

**The engine decides, the model performs.** The model never sees the deck. Its tools return facts as JSON, such as `{"status":"cards_on_table","step":3,"looksLeft":4,"recovering":false,"heard":"no","react":"Not there, huh? Sneaky card.","present":"Have a good look at this lot."}`, and only at the reveal the name of the card. The facts speak of cards on the table, never of the trick's own terms, so the magician never echoes them. Each result carries a fresh reaction to the answer and a fresh way to present the next cards, drawn so that no line comes back before the others and never twice in a row. Because the question is always "is your card here?", the persona asks it in fresh words every time and an answer still means the same thing.

**An answer is what the visitor said.** The visitor is transcribed in English only. `record_answer` names the cards it is about, and it records nothing unless the visitor's own latest words for those cards hold a clear English yes or no: noise, another language or an off topic remark comes back as `answer_not_recorded` with the reason and the words heard, and the magician asks again. The check waits briefly for a transcript still in flight, since the model often calls the tool just before it lands. The persona never explains the method and never names a card a tool did not return.

**Finding one wrong answer.** Visitors slip, and speech gets misheard. A trick that names the wrong card after one slip is a bad trick, so the engine adds a parity spread and, only when it is needed, three locate spreads and a check spread. Exhaustive tests run every card through an honest show, through a slip at each of the first seven spreads, and through every slip in the first seven combined with a slip during recovery.

**The visitor sees what was heard.** A misheard yes or no is the one mistake the engine cannot see, so every recorded answer goes to the stage as a `heard` event and a Yes or No chip sits on the spread for a beat before it gathers. The agent logs each `record_answer` with its step and value, and every line of the show in order: `visitor said` and `magician said`. Because the engine is pure, `pnpm replay-show <seed> <card> --answers yynyynn` replays a show from its seed: it prints the honest answer for every spread and the cards closest to the recorded answers, so a wrong reveal can be traced to the answer that went wrong.

**Explicit agent dispatch.** The magician registers with LiveKit under the name `magician`, so it never joins a room on its own. The api dispatches it to the room of one show, with the show id and the seed as metadata. One show, one room, one magician, and the seed never reaches the browser.

**The first word comes first.** The opening line is fixed copy, so it goes straight to the voice the moment the visitor's microphone is up, without waiting for the language model, while the realtime connection opens alongside. The ElevenLabs connection opens while the room connects, and the worker keeps a warm job process. Every show logs `first audio N ms after the job started`. Tools never wait on the api either: reports go out in the background, in order. Turns are quick too: the realtime model's semantic turn detection runs at high eagerness, the visitor's voice cuts the magician off at once, and the persona keeps every turn to one or two sentences.

**The card is named, then it flips.** The tool that reveals the card only hands the name to the model. The card goes on screen once the speech that names it has finished playing, so the stage never spoils the line.

**Every show ends.** A confirmed card, a second failed attempt, a declined fresh attempt or a visitor who asks to stop all end the same way: the stage takes a bow unless the card is on it, the magician says a short goodbye, and once it has played the magician leaves the room. A show also ends after 6 minutes, or after 45 seconds of silence, a "still there?" and 30 more seconds. Every limit sits in `apps/agent/src/limits.ts`. A show still marked started after 10 minutes, because the magician never arrived or crashed, is marked abandoned by the api.

**Ports, so the session is tested without LiveKit.** `TrickSession` depends on a stage port, a report port and a host port for the voice and the room, not on LiveKit. Its tests play whole shows against fakes and fake timers, including tool calls fired at the same time, a fresh attempt after a failed show or a wrong card, the reveal waiting for its line, every way a show ends, and a stage or api that fails. The api keeps LiveKit behind a gateway too, and its end to end tests swap in a fake.

**A rate limit on `POST /shows`, and a cap on every show.** Every show spends LiveKit minutes, OpenAI tokens and ElevenLabs characters. The api allows 5 new shows per minute per address, which caps how often shows start, and the magician ends every show after at most 6 minutes, which bounds how long each one runs. Visitor tokens expire after 10 minutes. Behind a reverse proxy, `TRUST_PROXY=1` makes the limit see the visitor's address. When the limit hits, the stage says the magician is resting.

**The api starts without LiveKit.** LiveKit settings are read when a show starts, not at boot. Without them `/health` still answers, and `POST /shows` answers 502 with one log line naming the missing variables and leaves no show row behind. Without `AGENT_SECRET` the events endpoint refuses every call.

## Run it locally

You need Docker, a LiveKit Cloud project, an OpenAI API key and an ElevenLabs API key.

```sh
cp .env.example .env
```

Fill in `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OPENAI_API_KEY`, `ELEVEN_API_KEY` and `AGENT_SECRET` (any long random string, for example from `openssl rand -hex 32`). `ELEVEN_VOICE_ID` is optional: any ElevenLabs voice your account can use, including a Voice Library voice you added. Without it the magician speaks with Brian, a premade deep American voice. `ELEVEN_MODEL` is optional too and defaults to `eleven_v3_conversational`, the expressive model; the same voice on `eleven_flash_v2_5` stands behind it. Then:

```sh
docker compose up --build
```

The stage is on http://localhost:3000 and the api on http://localhost:4000. Without keys the stack still comes up: the magician stops with a message naming what is missing, and Begin tells you the magician could not be reached.

To work on the code, use Node 22 and pnpm 10. Add `DATABASE_URL=postgresql://magician:magician@localhost:54330/magician` and `API_URL=http://localhost:4000` to `.env`, then:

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

## Kubernetes

The same stack also runs on a local kind cluster with kustomize: `pnpm k8s:up` builds the images, loads them and applies the manifests. Setup, hardening and how the keys reach the cluster are in [deploy/k8s/README.md](deploy/k8s/README.md).

## Tests

`pnpm test` runs 234 unit tests: 22 for the engine, 8 for the contracts, 10 for the api, 147 for the magician and 47 for the stage.

`pnpm --filter api test:e2e` runs 24 end to end tests against the compose PostgreSQL on port 54330, in its own `e2e` schema. They boot the real NestJS app and call it over HTTP, with LiveKit behind a fake gateway (one file runs with no LiveKit settings at all). They cover starting a show and the dispatch, the agent secret, storing events, a wrong card and the fresh attempt, stats, abandoning stale shows, the health check with the database up and down, the rate limit, and the api without LiveKit.

GitHub Actions runs typecheck, lint, the unit tests and the build on every push, plus the end to end tests against a PostgreSQL service, a build of each Docker image and a strict kubeconform check of the Kubernetes manifests.
