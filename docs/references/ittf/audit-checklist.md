# ITTF compliance audit checklist

A checklist for checking `packages/domain` against the ITTF rules, written for AI agents and humans. Rules are stated
in our own words with the clause that governs them; read the clause in the official text ([sources](README.md)) when a
check is in doubt. Verified edition: ITTF Statutes 2026, Handbook for Match Officials (HMO) 18th ed. 2026.

Last full audit: 2026-12-01 (two audits, one blind) — every item below COMPLIANT or a recorded decision (§6).

## 1. How to run an audit

1. **Work from the official text, not from this file's verdicts.** For a real audit run it *blind*: the auditor gets
   the official documents and the code, but not earlier audit reports or this checklist's "Decision" column, and forms
   its own verdict per item. Then compare with this checklist; every disagreement is resolved against the clause text.
   (The blind audit of 2026-12 found four violations the first audit had marked compliant.)
2. **Check the edition.** Compare the documents' editions/hashes with [README.md](README.md). If ITTF has published a
   newer edition, diff the clauses listed here first.
3. **For each item** give: clause · what the code does (file) · verdict COMPLIANT / NON-COMPLIANT / AMBIGUOUS (the text
   allows several readings — name the one the code chose) · evidence (a vector name, or the output of a probe).
4. **Evidence beats reading.** Write probes against the built package (`pnpm --filter @edgepong/domain build`, then
   import from `packages/domain/dist`) in a scratch directory; for draw rules use a brute-force oracle on small brackets
   (≤ 16 places) that enumerates every lawful draw. Hand-derive expected values from the clause, never from the code.
5. **Report** NON-COMPLIANT items with a minimal reproducer, the clause and the expected behaviour. Do not change code in
   an audit; fixes go through the normal spec → plan → TDD flow, and a changed rule decision is recorded in a spec/ADR.

Golden vectors that quote the Handbook verbatim: `packages/domain/src/scoring/__vectors__/ittf-hmo.json`.

## 2. Game, match, service, ends — `scoring/`

| ID | Clause | Rule (our words) | Code | Evidence / how to check |
|---|---|---|---|---|
| G1 | Law 2.11.1 | A game is won at 11; from 10:10 the first 2-point lead wins | `award-point.ts` (game win), `validate-result.ts` (after-the-fact) | vectors `deuce.json`; probe 11:10 (no), 12:10 (yes), 25:23 valid, 25:22 / 12:9 invalid |
| G2 | Law 2.12.1 | A match is best of an odd number of games | `rules.ts` (`gamesToWin` 1–4 = Bo1–Bo7) | match closes exactly at `gamesToWin`; nothing scored after |
| G3 | Law 2.13.1–2 | First server and ends are chosen by lot before the match | recorded, not drawn: `match.started { firstServer, sides }` | — |
| G4 | Law 2.13.3 | Service changes every 2 points; from 10:10 every point | `serve.ts` | point-by-point fuzz against a reference model; boundary 19→20 points |
| G5 | Law 2.13.6 | The first server of a game receives first in the next game | `serve.ts` (`gameFirstServer`) | `ittf-hmo.json` "Law 2.13.6" |
| G6 | Law 2.13.7 | Ends change after each game, and in the last possible game when a player first reaches 5 | `ends.ts`, latch in `award-point.ts` | Bo1/Bo3/Bo5 deciding game at 4 vs 5; swap only once |
| G7 | Law 2.14.1, 2.14.3; HMO 14.2 | A wrong server is corrected to the order established at the start of the match; points already played stand | `handlers/server-corrected.ts` | the correction also fixes later games' first server; score unchanged |
| G8 | Law 2.14.2 | Ends error is corrected at the score reached | ends are derived; `sides.swapped` is a manual toggle | — |

## 3. Expedite — `scoring/handlers/expedite-started.ts`

| ID | Clause | Rule | Evidence / how to check |
|---|---|---|---|
| E1 | Law 2.15.1–2; HMO 15.1.1, 15.2.1 | Not introduced once **at least 18 points** have been scored in the game (17 allowed) | 9:8 accepted, 10:8 rejected |
| E2 | Law 2.15.3; HMO 15.2.1 | Who serves next: ball in play when time is called → the server of the interrupted rally; ball not in play → the player who **received in the preceding rally**, a scored point or a let (a let is a rally, Law 2.5) | explicit `ballInPlay` flag; vectors in `expedite.json`, `ittf-hmo.json`; 1:1 (B serving) → let → expedite with ball not in play → **A** serves |
| E3 | Law 2.15.3 (our reading) | A penalty point is **not a rally**: it never changes "the receiver of the preceding rally" (a let does, E2); with no rally yet in the game → the game's first server by match order | A serves 2:0, penalty to B (2:1), expedite with ball not in play → **B** serves |
| E4 | Law 2.15.4 | Under expedite each player serves one point in turn; 13 good returns by the receiver win the point | `expedite-13-returns` only for the receiver while expedite is on |
| E5 | Law 2.15.5; HMO 15.1.3 | Expedite does not change the match's serving order; each later game starts with its match-order first server | game 2/3 first servers under expedite |
| E6 | Law 2.15.6 | Once introduced, expedite stays on to the end of the match | flag never cleared |

## 4. Time-outs and behaviour — `scoring/handlers/{timeout-taken,card-issued,guards}.ts`

| ID | Clause | Rule | Evidence / how to check |
|---|---|---|---|
| T1 | Reg 3.4.4.2 | One time-out per player per individual match | second request rejected (`TIMEOUT_ALREADY_TAKEN`) |
| T2 | Reg 3.4.4.2.3; HMO 13.1.1; Law 2.5 | Only between rallies **after the start of the game**: at least one rally in the current game — a scored point **or a let** (a let is a rally); penalty points are not rallies | 0:0 after start / between games rejected; after a let at 0:0 accepted; game opened 0:1 by a carried penalty rejected until a rally |
| T3 | Reg 3.4.4.2.6; HMO 13.1.4 | Both request at the same time → neither may take another | `side: 'both'` |
| C1 | Reg 3.5.2.2; HMO 17.2 | First (less serious) offence: formal warning, yellow card, no point; the warning lasts for the whole match | second yellow rejected |
| C2 | Reg 3.5.2.3; HMO 17.3.1 | After a warning: next offence 1 point to the opponent, the next 2 points (yellow + red) | sequence Y → YR(+1) → YR(+2) |
| C3 | Reg 3.5.2.4; HMO 17.3.1 | After 3 penalty points, further misbehaviour goes to the referee (no more penalty points) | a third yellow-red is rejected |
| C4 | HMO 17.3.2 | Penalty points are applied one at a time; unused ones carry into the next game (0-1 / 0-2), ignored if the match ended; the server is the one due at that score | `ittf-hmo.json` "HMO 17.3.2" vectors |
| C5 | Reg 3.5.2.2, 3.5.2.8 | Serious offence: play suspended and reported; the referee may disqualify (red card) | see decision D2 |

## 5. Tournaments — `tournament/formats/`

| ID | Clause | Rule | Code | Evidence / how to check |
|---|---|---|---|---|
| R1 | Reg 3.7.5.1 | Match points: win 2, loss in a played match 1, loss in an unplayed or unfinished match (walkover, retirement, disqualification) 0; ranking primarily by match points | `round-robin-groups/tally.ts`, `standings.ts` | PRD TR-10 |
| R2 | Reg 3.7.5.2 | Equal match points: decided **only by the matches between the tied players** — match points, then game ratio, then point ratio | `standings.ts`, `ratio.ts` | a vector where overall ratios would give a different order |
| R3 | Reg 3.7.5.3 | As soon as some tied players are separated, their matches are excluded and the rest restart from match points among themselves | `standings.ts` | 3-way tie split into 1 + pair; split into two pairs |
| R4 | Reg 3.7.5.4 | Still equal → lot | per-tie seeded lot | lots stable when unrelated results change |
| R5 | Reg 3.7.5.5 | Last round of a group: 1 v 2 if one qualifies, 2 v 3 if two qualify, … | `berger.ts`; plan rejects `advance.count ≠ qualifiersPerGroup` | every pair meets once; last-round pair |
| K1 | Reg 3.6.1.1 | First round of a knockout is a power of 2; byes fill the gap | `single-elimination/draw.ts` | n = 2…70 |
| K2 | Reg 3.6.1.2 | Byes go against the seeded places first, in seeding order, and are spread as evenly as possible (halves, quarters, eighths) | `draw.ts`, `bye-spread.ts` | 10 entries → byes 3:3 per half |
| K3 | Reg 3.6.2.3 | Seed 1 top, seed 2 bottom; 3–4, 5–8, 9–16, 17–32 drawn by lot among their specified places. **Seeded places are absolute** | `seeded-places.ts`, `tiers.ts` | no entry ever outside its tier |
| K4 | Reg 3.6.3.1, 3.6.3.3–4 (by analogy: "association" = `separationKey`, e.g. the group a qualifier came from) | As far as possible: a key's 1st and 2nd in different halves; its 3rd and 4th in quarters not held by the first two; its 5th and later only kept apart in the first round | `separation.ts`, `first-round.ts`; relaxed levels reported as `drawNotes` with reason `impossible` (proven) or `budget` (bounded search exhausted) | brute-force oracle ≤ 16 places: each level kept whenever any lawful draw keeps it; `drawNotes` for both reasons |
| K5 | Reg 3.6.4.1–3 | A completed draw is not altered once the event has started | slots fixed at stage creation; corrections never redraw (TR-11) | draw identical before/after any group result |

## 6. Decisions where ITTF is silent or we chose a reading

| ID | Topic | Decision | Recorded in |
|---|---|---|---|
| D1 | 21-point games (not ITTF) | 5 serves, deuce at 20:20, ends at 10 in the decider, expedite blocked from 38 points | spec 2026-11-29 §4.3 |
| D2 | Red card | Suspends play until the referee disqualifies (`match.abandoned`) or lets play continue (undo of the red card); coach/adviser cards (Reg 3.5.2.7) not modelled | spec 2026-12-01 §4 |
| D3 | Knockout seeding | Every entry is seeded by rank (Reg 3.6.2.2 caps the number of seeds, it does not require unseeded entries) | spec 2026-12-01 §4 |
| D4 | Group ratios with walkover/retirement | Walkover: winner credited the games needed, 0 points; retirement: games played + winner raised to the games needed, points as played | spec 2026-11-29 §4.5 |
| D5 | Penalty points | Count for the score and the normal serving order (HMO 17.3.2), but are not rallies (T2, E3) | spec 2026-12-01 §2 |
| D6 | Expedite trigger | The 10-minute clock is the client's job; the domain validates and applies `expedite.started` | spec 2026-11-29 §2 |
| D7 | Draw search limit | A separation (K4) or bye-spread (K2) level is kept whenever a draw keeping it together with the levels kept before it exists, but the search is bounded (4 searches of max(256, 16 · n) placements each): if the bound runs out first the rule is relaxed and reported as `budget` in `drawNotes` (a draw keeping it may exist); proven impossibility is reported as `impossible` | spec 2026-12-04 §2 |

## 7. Pitfalls found in past audits (check these first)

- A **let is a rally** (Law 2.5) — anything "after the first rally" must count lets.
- A **penalty point is not a rally** — it moves the score and the service order, not "the preceding rally".
- **Seeded places never move**; separation only chooses which place inside the tier.
- Association-style separation stops at quarters; **5th+ entries of a key are separated only in round 1**.
- A draw rule must be a **property of the finished draw**, never of the order in which lots were drawn.
- Exhausting a search budget is not proof that a rule is impossible: a level relaxed that way is reported as `budget`, never as `impossible`.
- HMO section numbers move between editions (penalty carry-over was 17.3.3 in the 16th ed., 17.3.2 in the 18th).
