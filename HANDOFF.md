# Englishly - Handoff

Status as of 2026-12-07. Plan source: `vocab-app-plan (1).md` (in the user's Downloads folder).

## What the app is
Vocabulary revision app for the senior high school English curriculum (2025 revision, about 3,100 words). It uses FSRS scheduling plus an auto-learnt rule.

```
/web      Vite + React + TypeScript app
/server   Fastify + Drizzle ORM (Postgres) API
/data     word-list pipeline (scripts, examples, review_flags.csv)
```

## Done
- **Server:** schema, first migration (`server/drizzle/0000_init.sql`, regenerated with `--name init`, includes `inflections`), auth, study / words / stats routes, placement endpoint, `reset-password` script, `db:seed` script (`server/src/scripts/seed-words.ts`).
- **Learning engine:** FSRS + learnt rule. The 60-day simulation test (`server/src/engine/simulation.test.ts`) found FSRS pushing unlearnt words weeks out. Fixed with `unlearntMaxIntervalDays: 1` in `engine.ts`. All 9 server tests pass, `tsc --noEmit` is clean.
- **Web app:** login, home, study (4 question types), placement check, word list, word detail, stats, settings. Builds, 12 tests pass.
- **Smoke test:** the server boots, `/api/health` returns 200, protected routes return 401 when logged out, a bad registration returns 400.
- **Word pipeline:** 3,099 headwords parsed from Appendix 2 and enriched from ECDICT.
- **Example sentences:** all 12 batches (`data/examples/in-01..12.json`) were drafted by subagents. Batches 01-10 were merged and validated (2,600 sentences, 0 `example_lacks_headword`). Batches 11 and 12 finished (260 and 239 sentences) but have NOT been validated yet.
- README.md with run steps.

## Not done / next steps (in order)
1. **Fill the 9 words with no meaning** as manual overrides (draft values below, review before use). Check `data/scripts` for where overrides go; otherwise add an overrides file and have `validate-words.ts` apply it.

| headword | pos | meaningZh | IPA |
|---|---|---|---|
| AI | abbr | abbr. 人工智能 (artificial intelligence) | /ˌeɪ ˈaɪ/ |
| app | n | n. 应用程序;手机应用 | /æp/ |
| café | n | n. 咖啡馆;小餐馆 | /ˈkæfeɪ/ |
| CE | abbr | abbr. 公元 (Common Era) (check the textbook sense; it may only mean 公元) | /ˌsiː ˈiː/ |
| download | v/n | vt. 下载 n. 下载;下载的文件 | /ˌdaʊnˈləʊd/ |
| internet | n | n. 互联网;因特网 | /ˈɪntənet/ |
| laptop | n | n. 笔记本电脑 | /ˈlæptɒp/ |
| online | a/ad | a. 在线的;联网的 ad. 在线地;联网地 | /ˌɒnˈlaɪn/ |
| PE | abbr | abbr. 体育课 (physical education) | /ˌpiː ˈiː/ |

2. **Check the encoding of `café`.** It showed as `caf?` in PowerShell output. Make sure the data files are UTF-8 and not just a console display issue.
3. **Run `npx tsx scripts/validate-words.ts`** in `/data`. Expected: `missing_example` 0, `missing_meaning` 0, `example_lacks_headword` 0, then `words.json` is written. Fix any example that lacks its headword.
4. **Database:** the user gave a Postgres host `panel.ymspace.dev:5432`, database `yumo_englishly`. The full connection string was redacted in chat, so the credentials are unknown. Ask the user for the string, or have them put it in `server/.env` as `DATABASE_URL`. Test the connection BEFORE writing it anywhere: `Test-NetConnection panel.ymspace.dev -Port 5432`, then a real login. Never print or commit the password.
5. Run the migration, `npm run db:seed` (in `/server`), then an end-to-end test against the real DB.

## Known issues for teacher review (not blockers)
- Tier counts are 1,600 / 502 / 997 against the official 1,600 / 500 / 1,000, so a few star markers may be off.
- 17 words have no IPA (for example `café`).
- 1,703 words have more than one part of speech and 885 have many senses. They are flagged in `data/review_flags.csv`.

## Notes for the next agent
- Environment: Windows, PowerShell. `tsx -e` compiles as CJS, so use a temporary `.mts` file for top-level await.
- The user wants questions asked if anything is unclear or in conflict.
- The user limits subagents to 3 at a time.
- Verify before claiming: only report a file written or a connection working after a tool result confirms it.
- The user prefers replies in Chinese.
