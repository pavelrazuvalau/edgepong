# ITTF compliance audit checklist

A checklist for checking `packages/domain` against the ITTF rules, written for AI agents and humans. Rules are stated
in our own words with the clause that governs them; read the clause in the official text ([sources](README.md)) when a
check is in doubt. Verified edition: ITTF Statutes 2026, Handbook for Match Officials (HMO) 18th ed. 2026.

Last full audit: 2026-12-01 (two audits, one blind) — every item below COMPLIANT or a recorded decision (§6).
Audit 2026-12-06 (Phase 4b app core): our own audit of the tournament commands, withdrawals, corrections and
export/import (`packages/app-core`, `packages/contracts`) added rows AC1–AC10 (§5.1) and D8–D10 (§6). Every new row is
COMPLIANT or a recorded decision; AC8, found open by that audit, is implemented by the 4b addendum (TR-12) and
is COMPLIANT against the vectors named in its row.
Audit 2026-12-11 (Phase 5 client UI): our own audit of what `apps/web` adds on top of the domain (toss, scorer,
referee sheet, edit form, enter-result, summary) added rows UI1–UI10 (§5.2) and D11–D14 (§6). Its four open items
(the toss, ends errors, the red-card ending, walkover after play) were settled by owner decisions of 2026-12-11 and
implemented; every UI row is COMPLIANT or a recorded decision.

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
| G3 | Law 2.13.1–2 | First server and ends are chosen by lot before the match | recorded, not drawn: `match.started { firstServer, sides }`; the client's lot and choices: UI1, D11 | — |
| G4 | Law 2.13.3 | Service changes every 2 points; from 10:10 every point | `serve.ts` | point-by-point fuzz against a reference model; boundary 19→20 points |
| G5 | Law 2.13.6 | The first server of a game receives first in the next game | `serve.ts` (`gameFirstServer`) | `ittf-hmo.json` "Law 2.13.6" |
| G6 | Law 2.13.7 | Ends change after each game, and in the last possible game when a player first reaches 5 | `ends.ts`, latch in `award-point.ts` | Bo1/Bo3/Bo5 deciding game at 4 vs 5; swap only once |
| G7 | Law 2.14.1, 2.14.3; HMO 14.2 | A wrong server is corrected to the order established at the start of the match; points already played stand | `handlers/server-corrected.ts` | the correction also fixes later games' first server; score unchanged |
| G8 | Law 2.14.2 | Ends error is corrected at the score reached | ends are derived; `sides.swapped` is a manual toggle, sent by the scorer's "Swap ends" (UI3, D12) | — |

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

### 5.1 App core — `packages/app-core` (tournament commands, export/import)

| ID | Clause | Rule (our words) | Code | Evidence / how to check |
|---|---|---|---|---|
| AC1 | Reg 3.7.5.1 | A withdrawal after the draw makes each remaining fixture of the entry a walkover for the opponent (2 / 0 match points, never rated); a fixture with a live match waits for it to end | domain `pipeline/withdrawals.ts`; `tournaments/commands/withdraw-entry.command.ts`, `project.ts`, `require-pending.ts` | group of 4: play one match, withdraw, check the derived walkovers and that recording on them is `FIXTURE_NOT_READY`; `withdraw-entry.command.spec.ts` "withdraws an entry: its remaining group fixtures are derived walkovers, never rated"; vectors `withdrawals.json` |
| AC2 | Reg 3.7.5.1 last sentence | A match defaulted after its completion becomes a loss in an unplayed match: correcting it to `walkover` is accepted and the loser drops to 0 match points | `tournaments/commands/correct-fixture-result.command.ts` | correct a played 2–1 to a walkover: the loser goes from 1 to 0 match points |
| AC3 | Reg 3.7.5.1 | An abandoned match with an outcome (retired, disqualified, walkover) decides its fixture; a voided or deleted match, or one abandoned without an outcome, frees it | `matches/tournament-match-reader.ts` (`fixtureResult`, `occupies`) | live `match.abandoned` retired → fixture done; `voidMatch` → pending; `record-fixture-result.command.spec.ts` "records a retired / disqualified outcome in a group: played, 0 match points for the loser, not rated" |
| AC4 | Reg 3.7.5.4 | A row decided by lot is `provisional` while its group has a fixture without a result; a slot resolves only from a complete group | `round-robin-groups/format.ts` (`standings`, `resolve`) | incomplete group with an untied pair → provisional; complete 3-cycle → lot, not provisional; `format.spec.ts` "marks lot-decided rows provisional while their group has a fixture without a result" |
| AC5 | Reg 3.6.4.3, 3.6.5.1; TR-11 | A correction re-projects; it voids only the knockout fixtures whose real sides changed, plus those that depend on them; it never voids a group result or a derived walkover, and never moves a slot | `tournaments/correction-voids.ts`, domain `simulate-correction.ts` | groups → 4-KO all played; swap a group's top two → exactly SF1, SF2 and F listed; J4 journey "a correction that voids" |
| AC6 | Reg 3.6.4.3 | After the draw the plan and entries are frozen; the only change is a withdrawal (a deletion); the draw can be undone only while no linked match ever existed | `tournaments/require-draft.ts`, `undo-draw.command.ts` | undo after a voided match → `TOURNAMENT_HAS_MATCHES` (`undo-draw.command.spec.ts`) |
| AC7 | Reg 3.6.2.5 (by analogy) | Draw by rating: the league Elo at the time of the draw, stored as seeds; later rating changes never move a seed; equal ratings by lot, the field sorted by player id | `draw-tournament.command.ts`, `seed-field.ts`, `rating/seeding-port.ts`, `project.ts` | draw, then change ratings: seeds unchanged; `draw-tournament.command.spec.ts` "breaks the tie the same way on every run and whatever order the entries were added in" |
| AC8 | Reg 3.5.2.9, 3.5.2.11 | Two match disqualifications in an event = disqualified from the event: the remaining fixtures are unplayed losses and any placing is forfeited (TR-12: the place stays empty, nobody moves up) | domain `pipeline/disqualifications.ts`, `project.ts` and `project-lenient.ts` (both modes), `advancement.ts` (`disqualified` on standings); app-core `tournaments/project.ts` (`at` = the match's `endedAt`, kept by corrections), `view.ts`; contracts `StandingView.disqualified` | 2 × `disqualified` for one entry → its next fixture is a walkover for the opponent; `__vectors__/disqualifications.json` (a) group of 4 → derived walkover, flag, ranks as computed, (b) played to the end → final standings unshifted, (c) one disqualification voided → no walkover, no flag, (d) manual withdrawal later than the second disqualification → out at the earlier time, (e)/(e2) both sides out → the later wins; `disqualifications.spec.ts` "a semi-final loser disqualified twice gives up the third-place match", correction cases; `record-fixture-result.command.spec.ts` "orders out times by the end of play, not by when a result was entered (CR-1)", "keeps the out time when the first disqualification is corrected …"; journey "TR-12: two disqualifications put an entry out of the event; a correction brings it back" (both stores) |
| AC9 | — (rules facts) | Export → import keeps outcomes, event logs (fold-checked), plan and rules, draw method and seed, seeds and `withdrawnAt`; the import refuses entry seeds that are not exactly 1..n after the draw (or any seed in a draft) | `contracts/app-core/data.ts`, `data/validate-*.ts` | J9 journey "export → import on a fresh device equals every query"; `validate-derived.spec.ts` "refuses seed 99 in a knockout plan", "refuses a duplicate seed in a groups-first plan (it would still project)" |
| AC10 | Reg 3.6.6, 3.5.2.11 | A withdrawn qualifier keeps its slot (its opponent gets a walkover, nobody is promoted); a withdrawn finalist keeps 2nd place | domain `withdrawals.ts`, `round-robin-groups/format.ts` `resolve` | 4-KO, finalist withdraws → final standings 1 the winner, 2 the withdrawn finalist; domain vector "quarter-finalist p03 withdraws after the groups" |

### 5.2 Client UI — `apps/web` (Phase 5)

The client never decides a rule: it renders the folded state and sends events the domain judges. These rows check
that the UI neither misrepresents a rule nor hides a lawful action. Paths are under `apps/web/src/`.

| ID | Clause | Rule (our words) | Code | Evidence / how to check |
|---|---|---|---|---|
| UI1 | Law 2.13.1–2 | The match starts with the result of the lot: by hand (tap the first server, "Swap sides"), or by the random toss, whose winner chooses serve, receive or the end while the opponent takes the other choice (D11); Start needs a server | `features/start-match` (`model/lot.ts`, `model/use-toss.ts`, `ui/toss-control.tsx`, `ui/lot-choice.tsx`), `entities/match/model/toss.ts` | `toss.spec.ts` "is fair over 10 000 draws…"; `lot.spec.ts`; `toss-control.spec.tsx` "the winner chooses to serve; the opponent chooses the end…", "the winner chooses the end; Start waits until the opponent chooses…", "cannot start before the serve is given" |
| UI2 | Law 2.13.3–2.13.7 | The scorer never computes the server, the ends, or the end of a game or match: it renders the folded state | `widgets/scorer` (`ui/court-area.tsx`, `model/use-ends.ts`) | `scorer-ends.spec.tsx`: in the deciding game the halves change ends at 5 (game to 11) and at 10 (game to 21), not a point earlier; the serve ball = `state.server` |
| UI3 | Law 2.14.1–2 | Server and ends errors are corrected from the scorer at the score reached: "Server is…" sends `server.corrected`, "Swap ends" sends `sides.swapped` (undoable) | `widgets/scorer/ui/server-dialog.tsx`, `ui/referee-common.tsx` | `referee-panel.spec.tsx` "Server is… asks who serves…", "Swap ends sends sides.swapped…"; `scorer-ends.spec.tsx` "Swap ends … and Undo swaps them back" |
| UI4 | Reg 3.4.4.2 | Time-out once per player per match: greyed after use; a refusal by the core is shown in plain words | `widgets/scorer/ui/player-referee.tsx`, `ui/scorer-status.tsx` | `referee-panel.spec.tsx` "timeout is disabled once used, and shows as a mark" |
| UI5 | Reg 3.5.2.2–3.5.2.4 | The referee sheet offers only the next lawful card (Yellow → Yellow-red ×2 → none) and Red. `nextCard` restates the domain's card order because the domain has no next-card query; it is an affordance, the core still rejects an illegal card | `widgets/scorer/model/referee-rules.ts` `nextCard` (cites `packages/domain/src/scoring/handlers/card-issued.ts`) | `referee-panel.spec.tsx` "offers Yellow first, then Yellow-red…", "after two yellow-red cards only Red is left" |
| UI6 | Reg 3.5.2.8; D2 | While a red card suspends play, ending the match defaults to Disqualified with the opponent of the carded player as winner (editable) | `widgets/scorer/ui/abandon-dialog.tsx` | `referee-panel.spec.tsx` "after a red card End match preselects Disqualified…" (sends `match.abandoned {disqualified, winner: other}`), "the red-card default stays editable" |
| UI7 | Law 2.15.1–2.15.6 | Expedite: offered below the threshold only; asks whether the ball was in play; the 13-return counter shows only under expedite and awards the receiver | `widgets/scorer/ui/referee-common.tsx`, `ui/expedite-dialog.tsx`, `ui/expedite-counter.tsx` | `referee-panel.spec.tsx` expedite specs; `expedite-counter.spec.tsx` |
| UI8 | MT-7; HMO 17.3.2 | Any event that would end the match (a point, a penalty card, an abandonment) is held for confirmation | `entities/match/model/decisive.ts`, `features/score-match/model/session-actions.ts` | `decisive.spec.ts` "returns the finished state when a card awards the deciding penalty point" |
| UI9 | Law 2.11.1, 2.12.1; D1 | After-the-fact entry and the edit form judge games only through the domain (`validateResult`, `isCompleteGame`, `validateRetiredResult`) | `features/record-result/model/result-entry.ts`, `entities/match/model/score-edit.ts` | 11:10 and 12:9 rejected; 25:23 and 22:20 (legacy) accepted; 1 game → one row (`enter-result-form.spec.tsx`, `score-edit.spec.ts`) |
| UI10 | — (project rule) | No UI text claims ITTF endorsement | `shared/i18n/en.json` | `grep -i ittf apps/web/src/shared/i18n/en.json` is empty |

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
| D8 | Played results of a withdrawn entry (Reg 3.7.5.1 last sentence) | They stand as played (a played loss keeps 1 match point); only a match defaulted after its completion is converted, by a correction (AC2) | spec 2026-12-05 §5.4 |
| D9 | Both sides withdrawn | The later withdrawer gets the walkover; at the same instant the better seed in the stage (no double walkover) | spec 2026-12-05 §5.4, §11.2 |
| D10 | No first-stage separation key | A club league has no associations (Reg 3.6.3); only group-of-origin separation in a knockout after groups | spec 2026-12-05 §11.1 |
| D11 | Random toss (Law 2.13.1–2) | The app's toss follows the lot and the choices: a fair 50/50 lot (injected random source) names the winner, who chooses serve, receive or the end; the opponent takes the other choice. Casual use: the toss may be repeated, or overridden by a tap on a half, until Start; the lot shown is always the drawn one. An officiated match may draw the lot at the table and enter the result by hand | spec 2026-12-10 §7.4; 05 §1.1 |
| D12 | Ends error in the scorer (Law 2.14.2) | "Swap ends" in the referee sheet sends `sides.swapped`; it is undoable, and disabled while a red card suspends play | 05 §1.1 (owner decision 2026-12-11) |
| D13 | Walkover after play started (Reg 3.7.5.1) | Walkover is offered only before the first rally: no point, game, card, time-out or expedite in the folded state, and no let the scoring session stored and did not undo (a let is a rally, Law 2.5, and leaves no trace in the folded state, so the session reads it from its own log); afterwards the ending is Retired, Disqualified or Other. Remaining gap: a let stored before the session opened is folded into its opening state, so a reopened session still offers Walkover after a let-only start (the outcome equals an unplayed match: no games); closing it needs a core query for a live match's events or a domain flag | 05 §1.1 (owner decision 2026-12-11; let handling corrected in the PR #35 gate) |
| D14 | Clocks (time-out 1 minute, expedite after 10 minutes) | Deferred to Phase 6: Phase 5 starts expedite by hand and does not time time-outs; the domain side is unchanged (D6) | 02 §7 (Phase 6); 05 §1.1 |

## 7. Pitfalls found in past audits (check these first)

- A **let is a rally** (Law 2.5) — anything "after the first rally" must count lets.
- A **penalty point is not a rally** — it moves the score and the service order, not "the preceding rally".
- **Seeded places never move**; separation only chooses which place inside the tier.
- Association-style separation stops at quarters; **5th+ entries of a key are separated only in round 1**.
- A draw rule must be a **property of the finished draw**, never of the order in which lots were drawn.
- Exhausting a search budget is not proof that a rule is impossible: a level relaxed that way is reported as `budget`, never as `impossible`.
- A **positional scorer is only as right as the ends it shows**: if the players do not change ends, the `+1` halves
  name the wrong players until "Swap ends" (D12) corrects them.
- HMO section numbers move between editions (penalty carry-over was 17.3.3 in the 16th ed., 17.3.2 in the 18th).
