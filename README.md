# Englishly

Vocabulary revision app for the senior high school English curriculum (2025 revision, about 3,100 words). Uses FSRS scheduling and an auto-learnt rule.

```
/web      Vite + React + TypeScript app
/server   Fastify API, Drizzle schema and migrations
/data     word list pipeline (PDF -> words.json)
```

## Setup

Install the root, server and web dependencies:

```
npm install
npm --prefix server install
npm --prefix web install
```

1. Create a Postgres database and copy `server/.env.example` to `server/.env`. Set `DATABASE_URL` and a long random `SESSION_SECRET`.
2. Create the tables and seed the words:

```
cd server
npm run db:migrate
npm run db:seed        # needs data/words.json, see "Word list" below
```

### Grading typed answers

Free-text answers are graded on the server. Rules run first: the headword, its listed
alternative forms, its inflections, a one-letter typo, and any other word in the list that
shares a sense with the target (accepted as a synonym, but it does not count toward
mastery). Anything the rules cannot settle is sent to an optional judge — set **one** of
these in `server/.env`:

```
JEV_API_KEY=...        # TypeSafe Jev: state + typed choice, calibrated confidence
LLM_API_KEY=...        # any OpenAI-compatible endpoint; set LLM_BASE_URL and LLM_MODEL too
```

Leave both blank and grading stays rule-only: no network calls, nothing to configure.
A judge that times out or answers with low confidence marks the answer "unverified" —
nothing is recorded, so a flaky network never counts as a wrong answer.

## Run

Run these commands from the repository root. Setup, migration and seeding only need to be repeated when their inputs change.

### Development: `npm run dev`

```
npm run dev
```

This starts both Fastify and Vite, with hot reloading. Open **http://localhost:5173** (or the address Vite prints if that port is occupied). Vite proxies `/api` requests to Fastify at `http://127.0.0.1:3001`. Press Ctrl+C once to stop both.

To run them separately, use `npm run dev:api` and `npm run dev:web` in two terminals.

### Combined app: `npm start`

```
npm start
```

This builds the website, then starts one Fastify process that serves both the website and the API. Open **http://127.0.0.1:3001**. Press Ctrl+C to stop the app. Run `npm start` again after changing the website so the build is refreshed.

The combined app still requires Node.js and `server/.env`; it is not a standalone executable. The database remains remote.

## Word list pipeline (`/data`)

```
npx tsx scripts/extract-text.ts     # PDF Appendix 2 -> source/appendix2.txt
npx tsx scripts/parse-wordlist.ts   # -> words_raw.csv (3,099 headwords, tier 0/1/2)
npx tsx scripts/enrich-words.ts     # + ECDICT pos, IPA, meaning, inflections
npx tsx scripts/split-batches.ts    # -> examples/in-NN.json for drafting sentences
npx tsx scripts/validate-words.ts   # applies word_overrides.json, merges examples, validates, writes words.json
```

Example sentences are AI-drafted and must be reviewed by a teacher, together with every word listed in `review_flags.csv`.

## Admin

Reset a forgotten password:

```
cd server
npm run reset-password -- <username> <new-password>
```

## Tests

From the repository root:

```
npm test
```
