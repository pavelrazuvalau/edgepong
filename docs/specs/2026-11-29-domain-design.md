# Phase 3: `packages/domain` — scoring, rating, tournament formats — design

- **Status:** Approved · 2026-11-29
- **Roadmap:** PRD §7, Phase 3 — "`packages/domain`: scoring rules, Elo, tournament formats + test vectors"
  → outcome "≥ 90% coverage".
- **Requirements covered (domain part only):** MT-1, MT-2, MT-3 (`isRatable`), LV-2, LV-9 (rules applied by
  the fold), RT-1, RT-2, TR-3, TR-4, TR-5, TR-6, TR-7, TR-10, TR-11 (simulation). The modules that store,
  authorize and expose these come in Phases 5–7.
- **Relies on:** ADR-0001 (modular monolith), ADR-0006 (event-sourced match), ADR-0008 (Elo as a projection);
  docs 03 §1.4/§6, 05 §1, 06 §2/§3/§5.
- **Rule sources:** ITTF Statutes 2026 (effective 1 Jan 2026), Laws ch. 2 and Regulations ch. 3; ITTF Handbook
  for Match Officials, 16th ed. (2022) — cited as *HMO* — for points the Statutes leave to officiating
  (the 18th ed., Feb 2026, was not downloadable; section numbers may have shifted).

## 1. Intent

`packages/domain` is the one place where the rules of the game live. The server uses it as the
authoritative check, the client uses the same code for instant offline feedback (ADR-0006), and the
`rating` and `tournaments` modules use it as pure projections of match history (ADR-0008, 03 §3.2).
If two copies of a rule ever disagree, a point is lost or a bracket is wrong — so there is exactly one
copy, it has no dependencies, and its behavior is pinned by JSON test vectors.

The phase delivers three blocks, built in this order because each later block consumes the earlier one:

1. **Scoring** — `MatchRules`, the match event fold (incl. referee events), after-the-fact result validation,
   and one `MatchOutcome` type that rating and tournaments consume.
2. **Rating** — the `RatingCalculator` strategy and its Elo implementation, deterministic recomputation.
3. **Tournaments** — the `TournamentFormat` strategy, formats `round-robin-groups` and `single-elimination`,
   seeding, and a pure multi-stage pipeline that also simulates corrections (TR-11).

### 1.1 Approaches considered (tournament structure)

| Approach | Trade-off | Verdict |
|---|---|---|
| **A. One format per stage + a pure stage pipeline in the domain** | all hard logic (stage transitions, TR-11) is pure, vector-tested and ≥ 90% covered; the server module stays thin; new combinations (Swiss → playoff, knockout only) need no core change. Costs: an advancement contract between stages must be designed now | **chosen by the user** |
| B. One composite `groups-then-knockout` format | fastest now; every future stage combination becomes a new format with duplicated logic, against the strategy-registry rule (03 §6) | rejected |
| C. Domain ships algorithms only; stages and TR-11 orchestrated in the server module | smaller domain; the riskiest logic leaves the vector-tested package and breaks 03 §1.4 | rejected |

## 2. Goals, non-goals, anti-goals

**Goals**

- Every rule in §4 is a pure, deterministic function: same input → same output, on Node and in every
  supported browser.
- JSON test vectors are the main correctness guarantee for scoring, rating and tournaments; together with
  unit tests they give ≥ 90% lines/branches/functions/statements (threshold already in `vitest.config.ts`).
- Rule decisions are traceable: each non-obvious rule cites its ITTF clause in code comments and vectors.
- Extension points are registries (03 §6): a new scoring preset, rating formula or tournament format is a
  new folder plus one registry entry.

**Non-goals (this phase)**

- Persistence, HTTP/WS, authorization, Zod schemas (contracts mirror domain types in Phases 5–7).
- Doubles, double elimination, Swiss, consolation brackets, Glicko/TrueSkill, seasons (PRD §6).
- Time: the 10-minute expedite trigger and the 1-minute time-out countdown are client UI driven by a `Clock`;
  the domain only validates and applies the resulting events.
- Scheduling onto tables (TR-8 table assignment) — the domain provides "pending fixtures"; the module assigns tables.
- Anti-farming damping of repeated matches (Eleven-style K/n per series) — **decided by the user: not in MVP**.

**Anti-goals**

- Any runtime dependency, Node API, DOM API, `Date`, `Math.random` or exception for domain errors.
- A `switch` over format/formula/event type in core code that a new strategy would have to edit.
- Floats in comparisons where an exact answer exists (ratios are compared by cross-multiplication).

## 3. Constraints

- 06 §2: `packages/domain` has no dependencies (`pkg-domain-no-deps`, `pkg-no-node-builtins`).
- 06 §3: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; no `any`; errors as `Result<T, E>`;
  branded IDs; randomness only through an injected source.
- 06 §1: size limits are warnings; the fold is split by event type (one handler per file), not into a
  growing `switch`.
- 06 §5: TDD — every test seen failing first for the right reason; failure paths are tests; no real time or
  randomness; Vitest runs shuffled in CI.
- Existing exports `Result`, `ok`, `err`, `Brand` stay source-compatible.

## 4. Design

### 4.1 Package layout and exports

```
packages/domain/src/
├─ index.ts                      shared kernel re-exports (Result, Brand, DomainError, Side, random)
├─ shared/
│  ├─ result.ts · brand.ts       (exist)
│  ├─ domain-error.ts            DomainError<Code>
│  ├─ side.ts                    Side = 'A' | 'B', other(side)
│  ├─ random.ts                  RandomSource + seededRandom(seed: string)
│  └─ registry.ts                createRegistry<T extends { id: string }>()
├─ scoring/
│  ├─ index.ts
│  ├─ rules.ts                   MatchRules, presets, validateRules
│  ├─ events.ts                  ScoreEvent union
│  ├─ state.ts                   MatchState (derived view)
│  ├─ fold.ts                    foldMatch(rules, events)
│  ├─ undo.ts                    resolveUndos(events)
│  ├─ serve.ts · ends.ts         server/receiver and ends derivation
│  ├─ handlers/<event-type>.ts   one handler per event type, registered in handlers/index.ts
│  ├─ outcome.ts                 MatchOutcome, isRatable
│  ├─ validate-result.ts         after-the-fact result validation (MT-2)
│  └─ __vectors__/*.json
├─ rating/
│  ├─ index.ts
│  ├─ calculator.ts              RatingCalculator<Params> contract
│  ├─ registry.ts
│  ├─ elo/                       params.ts, expected.ts, k-factor.ts, round.ts, elo.calculator.ts
│  ├─ recompute.ts
│  ├─ recompute.bench.ts         10,000-match budget (not part of `test`)
│  └─ __vectors__/*.json
└─ tournament/
   ├─ index.ts
   ├─ ids.ts                     EntryId, FixtureId, StageId
   ├─ format.ts                  TournamentFormat<Config, State> contract
   ├─ registry.ts
   ├─ seeding/                   by-rating.ts, manual.ts, random.ts
   ├─ formats/round-robin-groups/  config.ts, snake.ts, berger.ts, standings.ts, tiebreak.ts, format.ts
   ├─ formats/single-elimination/  config.ts, draw.ts, byes.ts, separation.ts, format.ts
   ├─ pipeline/                  plan.ts, advancement.ts, project.ts
   ├─ simulate-correction.ts     TR-11
   └─ __vectors__/*.json
```

`package.json` `exports`: `"."`, `"./scoring"`, `"./rating"`, `"./tournament"` (types + JS from `dist/`),
matching how 03/05 already name them (`@edgepong/domain/scoring`). The existing depcruise pattern
`^@edgepong/domain(?:/|$)` already allows subpaths.

### 4.2 Shared kernel

- `DomainError<Code extends string> = { readonly code: Code; readonly details?: Readonly<Record<string, string | number | boolean>> }`.
  Codes are `UPPER_SNAKE` string-literal unions per area (`ScoringErrorCode`, `RatingErrorCode`,
  `TournamentErrorCode`). No message text and no secrets — the application layer maps codes to
  `contracts/errors` codes and messages (06 §3). These domain codes are not added to `contracts` in this phase.
- `RandomSource = { nextInt(maxExclusive: number): number }`. `seededRandom(seed: string)` is a small,
  documented, pure PRNG (string hash → 32-bit state → e.g. mulberry32 or sfc32; builder's choice, pinned by
  vectors). The server creates the seed through its `RandomSource` port and stores it with the tournament, so
  every recomputation draws the same lots (TR-11 stability). A `shuffle(items, random)` (Fisher–Yates) lives here.
- `createRegistry` returns `{ get(id): Result<T, DomainError<'UNKNOWN_STRATEGY'>>, ids(): string[] }` built from a
  fixed list; duplicate ids are a programming error caught by a test.

### 4.3 Scoring (`@edgepong/domain/scoring`)

#### Rules and presets

`MatchRules` is the one in 05 §1 (`gamesToWin`, `pointsPerGame`, `winBy: 2`, `servesPerTurn`,
`deuceServesPerTurn: 1`, `swapEndsInDecider`). Derived thresholds, so 11- and 21-point games share one code path:

| Derived | 11-point (ITTF) | 21-point (legacy) |
|---|---|---|
| deuce from | 10:10 | 20:20 |
| ends change in the deciding game at | 5 (Law 2.13.7) | 10 |
| expedite not introduced once total points ≥ | 18 (Law 2.15.2) | 38 (= 2 × (points − 2)) |

Presets in a registry: `ittf-11` (11 points, 2 serves) and `legacy-21` (21 points, 5 serves), each combined
with Bo1/3/5/7 (MT-1). `validateRules(input)` rejects combinations outside the type (e.g. 21 points with 2 serves).

#### Events

Domain event payloads — the fields the fold needs; the transport envelope (`eventId`, `seq`, `leaseId`,
`epoch`, `clientTs`) belongs to `contracts`/`matches` and is not seen by the fold.

| `type` | Payload | Notes (rule source) |
|---|---|---|
| `match.started` | `firstServer: Side`, `sides: { left: Side }` | first event; `sides` = who starts at the left end (Law 2.13.1–2) |
| `point.won` | `side`, `reason?: PointReason` | default `rally`; `expedite-13-returns` only while expedite is on and only for the receiver (Law 2.15.4); `penalty` is never sent — penalty points are derived from cards |
| `let.called` | `reason?` | no score/serve change; matters for the expedite server rule below |
| `timeout.taken` | `side: Side \| 'both'` | one per side per match; `both` uses up both (Reg 3.4.4.2, 3.4.4.2.6) |
| `card.issued` | `side`, `card: 'yellow' \| 'yellow-red' \| 'red'` | sequence below (Reg 3.5.2.2–4, HMO 17.3) |
| `expedite.started` | — | rules below (Law 2.15) |
| `server.corrected` | `server: Side` | fixes the serving order from the next point; points stand (Law 2.14) |
| `sides.swapped` | — | manual change of ends |
| `event.undone` | — | undoes the last undoable event |
| `match.abandoned` | `reason: 'retired' \| 'walkover' \| 'disqualified' \| 'other'`, `winner?: Side` | `winner` required except for `other`; `walkover` is also valid before `match.started`; undoable (a mistaken tap resumes the match) |
| `result.corrected` | `outcome: MatchOutcome`, `reason` | organizer override with any outcome kind (e.g. a player defaulted after the match → `walkover`, Reg 3.7.5.1); validated like an after-the-fact result |

`PointReason` as in 05 §1.

#### The fold

`foldMatch(rules, events): Result<MatchState, ScoringError>` where
`ScoringError = DomainError<ScoringErrorCode> & { atIndex: number }` (index of the first rejected event).

1. `resolveUndos(events)`: walk the log; each `event.undone` removes the latest still-effective **undoable**
   event (`point.won`, `let.called`, `timeout.taken`, `card.issued`, `expedite.started`, `server.corrected`,
   `sides.swapped`, `match.abandoned`). An undo with nothing undoable is `NOTHING_TO_UNDO`. `match.started`
   and `result.corrected` are not undoable (a wrong correction is fixed by another `result.corrected`); an
   undo after `result.corrected` is rejected. Undo works across a game boundary and after the match was won on
   points (the final point can be undone); whether the `matches` module accepts that after it published
   `MatchFinished` is that module's policy (Phase 6).
2. Fold the effective events from an empty state. Each event type has its own handler
   `(state, event, rules) → Result<MatchState, …>`, looked up in a map keyed by `type`.
3. The server validates an incoming event by folding `storedLog + [event]`; the client does the same. A match
   has a few hundred events, so a full refold per event is cheap and keeps one code path.

Rejections (non-exhaustive, each a vector): event before `match.started` (`MATCH_NOT_STARTED`), second
`match.started`, any event after the match ended except `event.undone` / `result.corrected`
(`MATCH_FINISHED`), second time-out for a side, an out-of-sequence card, a disallowed expedite, an
`expedite-13-returns` point for the server or without expedite, an `abandoned` without a required winner,
an invalid `result.corrected`.

#### Derived state (`MatchState`)

`status` (`not-started` · `in-progress` · `finished` · `abandoned`), completed `games`, current game score,
`gamesWon`, `server` / `receiver`, ends (who is at the left end), `gamePoint` / `matchPoint` (side or null),
`isDecidingGame`, time-outs used per side, card status and penalty points awarded per side,
`suspendedBy` (side after a red card, else null), `expedite`, `winner`, `outcome: MatchOutcome | null`.

#### Rule details (decided against ITTF)

- **Game and match.** First to `pointsPerGame`, from deuce a 2-point lead (Law 2.11.1); first to `gamesToWin` games.
- **Service order.** Change after every `servesPerTurn` points; from deuce, or under expedite, every point
  (Law 2.13.3). The first server of game *n+1* is the first receiver of game *n* (2.13.6). The server is
  always *derived from the score and the match's sequence*, so penalty points move the server like any point
  (HMO 17.3.3: "the server is the one who should have been serving at that score").
- **`server.corrected`.** If the given server differs from the derived one, the match's serving sequence is
  flipped from that point on (for later games too, because the sequence "established at the beginning of the
  match" was recorded wrong); score unchanged (Law 2.14.1, 2.14.3).
- **Ends.** Players change ends after each game, and in the deciding game when one side first reaches the
  threshold, if `swapEndsInDecider` (2.13.7); `sides.swapped` toggles ends manually.
- **Expedite** (Law 2.15, HMO 15). Rejected if already on or if the current game has ≥ the threshold of total
  points. After it starts: if the last effective event of the game is `let.called` (the rally was interrupted),
  the server of that rally serves next; otherwise the receiver of the previous rally serves next; then service
  alternates every point. Each later game starts with the server due by the match sequence (HMO 15.1.3) and
  alternates every point. On until the match ends.
- **Cards** per side: `yellow` only as the first card (warning, no points). `yellow-red` only after a warning:
  the first awards 1 point to the opponent, the second 2 points; a third `yellow-red` is rejected
  (`CARD_SEQUENCE_INVALID`) because further misbehaviour goes to the referee (Reg 3.5.2.3–4, HMO 17.3.1).
  `red` is allowed at any time (Reg 3.5.2.2/3.5.2.8). It means "play suspended, the referee decides": the
  state becomes `suspended` (`suspendedBy: side`) and every event except `match.abandoned` and `event.undone`
  is rejected (`MATCH_SUSPENDED`). The referee either disqualifies — `match.abandoned {reason: 'disqualified',
  winner: opponent}` — or lets play continue, recorded by undoing the red card. *(Corrects 05 §1.1, which said "2 points every further time".)*
- **Penalty points across games** (HMO 17.3.3): penalty points are applied one at a time; if one ends the game,
  the remaining ones open the next game (0:1 / 0:2 for the opponent); if one ends the match, the rest are
  ignored. A card issued between games applies to the next game. Undoing the card removes its points, because
  they are derived.
- **Time-outs.** One per side per match; `both` requires both unused (Reg 3.4.4.2.6).

#### Outcome and after-the-fact results

```ts
type GameScore = readonly [a: number, b: number];
type MatchOutcome =
  | { kind: 'played'; winner: Side; games: readonly GameScore[] }
  | { kind: 'retired' | 'disqualified'; winner: Side; games: readonly GameScore[] } // last game may be partial
  | { kind: 'walkover'; winner: Side };
```

- The fold sets `outcome` when the match is won on points (`played`), abandoned with a winner, or corrected
  (`result.corrected` gives its own outcome). `match.abandoned {reason: 'other'}` without a winner has no outcome.
- `validateResult(rules, games)` (MT-2, used for after-the-fact entry and `result.corrected`): every game is
  complete and valid (winner reaches `pointsPerGame`; if the loser has ≥ `pointsPerGame − 1`, the margin is
  exactly 2, else the winner has exactly `pointsPerGame`), the match ends exactly when a side reaches
  `gamesToWin`, no game after that. Errors name the offending game index. `validateRetiredResult` accepts a
  partial last game.
- `isRatable(outcome)` is true only for `played` (ADR-0008: abandoned/walkover/retired are not rated); the
  friendly flag (MT-3) is a match attribute checked by the `rating` module.

### 4.4 Rating (`@edgepong/domain/rating`)

```ts
interface RatingCalculator<Params> {
  readonly id: string;                                   // 'elo'
  validateParams(input: unknown): Result<Params, DomainError<RatingErrorCode>>;
  recompute(input: RecomputeInput<Params>): RecomputeOutput;
}
type RatedMatch = { matchId: MatchId; playedAt: number /* epoch ms */; a: PlayerId; b: PlayerId; winner: Side };
type PlayerRating = { rating: number; ratedMatches: number };
type RecomputeInput<P> = { params: P; start: ReadonlyMap<PlayerId, PlayerRating>; matches: readonly RatedMatch[] };
type RatingEntry = { matchId; playerId; before; after; delta; k };   // two per match
type RecomputeOutput = { entries: readonly RatingEntry[]; standings: ReadonlyMap<PlayerId, PlayerRating> };
```

- **Elo params** (RT-1, league settings): `initialRating` (default 1500), `provisionalK` (40),
  `provisionalMatches` (10), `k` (20); validated ranges (builder sets sensible bounds, e.g. K 1–100).
- **Formula** (PRD §4.3): `E = 1 / (1 + 10^((Rb − Ra)/400))`, `Δ = K · (S − E)`.
- **Integer ratings** — **decided by the user**: ratings are integers; each Δ is rounded per match,
  **half away from zero** (+12.5 → +13, −12.5 → −13) so winner and loser round symmetrically.
- **K per player**: `provisionalK` while that player's rated matches *in this league* before this match are
  fewer than `provisionalMatches`, else `k`. Deltas of a pair are therefore not always zero-sum (expected Elo behavior).
- **Recompute** (RT-2, ADR-0008): matches are sorted by `(playedAt, matchId)` inside `recompute` (the caller
  need not sort); a player missing from `start` begins at `initialRating` with 0 matches. Recomputing from the
  standings just before the earliest affected match gives the same result as recomputing everything
  (property test). No rating floor.
- **Determinism note:** `10 ** x` is not guaranteed bit-identical across JS engines; rating runs only on the
  server, and vectors pin results, so this is accepted.
- **Budget:** `recompute.bench.ts` (Vitest bench, not in `test`/CI gates) shows 10,000 matches < 1 s.

### 4.5 Tournaments (`@edgepong/domain/tournament`)

#### Format contract (refines 03 §6)

```ts
interface TournamentFormat<Config, State> {
  readonly id: string;
  validateConfig(input: unknown): Result<Config, DomainError<TournamentErrorCode>>;
  initialize(entries: readonly SeededEntry[], config: Config, random: RandomSource): Result<State, …>;
  fixtures(state: State): readonly Fixture[];          // all known fixtures, with status
  pendingFixtures(state: State): readonly Fixture[];   // both sides known, no result yet
  applyResult(state: State, result: FixtureResult): Result<State, …>;
  standings(state: State): readonly Standing[];
  isComplete(state: State): boolean;
}
type SeededEntry = { entryId: EntryId; seed: number };         // 1 = top seed
type Fixture = { id: FixtureId; stageId; round: number; groupId?: string; a: EntryId | null; b: EntryId | null; status: 'waiting' | 'ready' | 'bye' | 'done' };
type FixtureResult = { fixtureId: FixtureId; outcome: MatchOutcome };
```

`FixtureId`s are deterministic **positional** ids (`<stage>-g2-r3-m1`, `<stage>-r1-m4`), never derived from
participants, so a recomputation after a correction keeps the id while the participants may change — that is
how TR-11 detects affected fixtures. `applyResult` rejects unknown fixtures, fixtures not `ready`, and
duplicate results.

#### Seeding (TR-3)

`seedByRating(entries with rating, random)` — descending rating, ties drawn by lot; `seedManual(order)`;
`seedRandom(entries, random)`. All return `SeededEntry[]`.

#### `round-robin-groups` (TR-4, TR-5, TR-10)

- Config: `groupCount` **or** `groupSize`, `qualifiersPerGroup` (used by the pipeline and by the last-round rule).
- **Snake seeding**: seeds 1…g into groups 1…g, then g+1…2g into groups g…1, and so on; uneven groups differ by at most one.
- **Schedule**: Berger tables (circle method; a bye slot for odd sizes). The last round contains the match
  between group positions 1–2 if one player qualifies, 2–3 if two qualify, and so on (Reg 3.7.5.5).
- **Match points** (Reg 3.7.5.1): win 2; loss in a played match 1; loss in a walkover, retirement or
  disqualification 0. *(Retirement = 0 — **decided by the user**, following ITTF; PRD TR-10 said 1 and is
  corrected in the same change.)*
- **Games and points for tie-breaks** (builder-facing call, see §5): walkover — winner credited
  `gamesToWin` games, 0 points either side; retired/disqualified — games actually completed plus the winner
  credited up to `gamesToWin`; points as actually played (incl. the partial game).
- **Ranking** (Reg 3.7.5.2–4): primarily by match points. Players level on match points are ordered **only by the
  matches between them**: match points, then games won/lost ratio, then points won/lost ratio. As soon as some
  players are separated at a step, the remaining still-equal players are re-ranked from the first step using
  only the matches among themselves (3.7.5.3). Anything still equal is decided by lot via the seeded
  `RandomSource`. Ratios are compared by cross-multiplication (x/0 is larger than any finite ratio; 0/0 equal).
  Each `Standing` carries the deciding criterion (`matchPoints` · `headToHead` · `gameRatio` · `pointRatio` · `lot`)
  so the UI can explain the order.
- Standings are computed for incomplete groups too (live tournament page, TR-9).

#### `single-elimination` (TR-6, TR-7)

- Bracket size: next power of two ≥ entries (Reg 3.6.1.1); byes against the top seeds in seeding order, spread
  as evenly as possible (3.6.1.2); a bye fixture advances its player without a match.
- **Seed placement** (Reg 3.6.2.3): seed 1 at the top of the first half, seed 2 at the bottom of the second
  half; seeds 3–4 drawn by lot between the remaining quarter positions, 5–8 among the eighth positions, and so on.
- **Separation** (TR-6, by analogy with association separation, Reg 3.6.3.3–4): entries may carry a
  `separationKey` (the group they came from). Entries with the same key are drawn into different halves, and
  the third and fourth of a key into quarters not occupied by the first two, as far as possible.
  **Separation overrides the seed tiers:** only the best entry of each key is placed by Reg 3.6.2.3; the others
  are drawn into the free positions of the opposite half (quarter) from their key's earlier entries.
- **Slots, not players.** The draw places *slots*. Standalone, a slot is an entry. After a group stage, a slot
  is a placeholder "position p of group g" (ITTF qualification-draw practice), filled when that group is
  complete. So the draw depends only on the plan and the seed — never on results — and is made once, when the
  stage is created (Reg 3.6.4.3: a draw is not changed once the event has started).
- Optional third-place fixture between the semi-final losers (`thirdPlace: boolean`).
- A walkover or retirement advances the winner like any result.
- Standings: winner, runner-up, 3rd (from the third-place fixture, or both semi-final losers as joint 3rd), then by
  round reached.

#### Pipeline (`projectTournament`)

```ts
type TournamentPlan = { stages: readonly StagePlan[] };
type StagePlan = { stageId: StageId; formatId: string; config: unknown; advance?: Advancement };
type Advancement = { kind: 'top-per-group'; count: number };   // from this stage into the next
projectTournament(plan, entries: SeededEntry[], seed: string, results: readonly FixtureResult[])
  : Result<TournamentProjection, DomainError<TournamentErrorCode>>
```

- All stages are initialized up front: stage 1 from the entries, stage *k+1* from the slots that `advance`
  defines (`count` per group of stage *k*). For groups → knockout, the slots are seeded group winners first (in
  group order — group 1 holds seed 1 by snake seeding), then runners-up, …, each with `separationKey` = group,
  so a runner-up lands in the other half from their own group winner. A slot is filled from the group's
  standings once that group is complete; a knockout fixture becomes `ready` when both of its sides are filled.
- Results are applied in the order given; a result for a fixture that does not exist or is not `ready` in the
  projection is an error, except in `simulateCorrection` (below), which reports it instead.
- The projection exposes per stage: fixtures, pending fixtures, standings, completeness; and the overall final standings.
- Every random draw uses its own stream derived from the tournament seed and a fixed label
  (`<stageId>/draw`, `<stageId>/<groupId>/lot`), so draws never shift when unrelated results change and the
  same inputs always give the same draws.

#### Correction simulation (TR-11)

`simulateCorrection(plan, entries, seed, results, correction: FixtureResult, started: ReadonlySet<FixtureId>)`
re-projects with the corrected result and compares fixtures by id with the current projection. It returns
`{ projection, voided: FixtureId[] }`, where `voided` lists fixtures that have a result or are in `started`
and whose participants changed or that no longer exist. Results of voided fixtures are dropped from the new
projection. Because the draw is fixed by slots, a group correction voids only the knockout fixtures whose
slot occupant actually changes (and the matches downstream of them). An empty `voided` means the
correction is safe to apply directly; the `tournaments` module turns a
non-empty list into `CORRECTION_AFFECTS_BRACKET` until the organizer confirms (03 §3.2).

### 4.6 Test vectors and tests

- **Format** (one file per scenario or a small array per file):
  `{ "name", "rules" | "preset", "events": [...], "expect": { …partial MatchState } }` or
  `"expectError": { "code", "atIndex" }`. Rating: `{ params, start, matches, expect: { entries, standings } }`.
  Tournaments: `{ plan, entries, seed, results, expect: { …partial projection } }`.
- Loaded with `import.meta.glob('./__vectors__/*.json', { eager: true })` in one runner spec per area (no
  Node APIs in the domain package); expectations compared with `toMatchObject`.
- Minimum vector set: a full Bo5 at 11; a 21-point game; deuce runs; ends in the decider; undo across a game
  boundary and of the final point; every referee rule in §4.3 incl. penalty carry-over and the expedite server
  rule; every rejection code; after-the-fact validation (valid and each invalid shape); Elo defaults (equal
  ratings, upset, provisional → regular K, rounding at .5 both signs); group of 3/4/5 with 2-, 3- and 4-way ties
  incl. one decided by lot; ratios with 0 losses; walkover/retirement in a group; bracket of 5/6/8/12 entries
  with byes and separation; J4 (12 players → 3 groups → top 2 → 8-bracket with byes); a TR-11 correction that
  changes a qualifier with a started dependent match.
- Unit/property tests cover what vectors express poorly: registries, PRNG determinism, recompute-from-checkpoint
  equivalence, snake/Berger invariants (every pair meets exactly once).

### 4.7 Docs updated in the same change

- `05` §1/§1.1: `sides` payload, expedite threshold "≥ 18 total points" and the server rule, card sequence
  (1 then 2 points, then referee), penalty carry-over, `timeout.taken {side: 'both'}`, undo of the final point,
  walkover before start.
- `02` TR-10: loser of a retirement gets 0 match points (ITTF Reg 3.7.5.1).
- `03` §6: the refined `TournamentFormat` contract, the pipeline and `simulateCorrection`; export subpaths.
- No ADR: TR-10 is a requirement correction and the rest refines existing decisions (03 §6, ADR-0006/0008).

## 5. Decisions made in this design (assistant's calls, open to correction)

- Undo-by-normalization plus a full refold per event (simplicity over incremental state).
- Penalty points counted toward the server derivation; a card after the match ended is rejected.
- `server.corrected` flips the whole remaining sequence, including later games.
- Expedite threshold for 21-point games: 38 total points (ITTF has no rule for 21-point games).
- Walkover/retirement game and point credits for tie-breaks (as §4.5; the Statutes do not specify them —
  same as common open-source practice).
- Knockout drawn up front by slots ("position p of group g"), filled as each group completes — so the draw
  never changes after corrections and TR-11 voids as little as possible (Reg 3.6.4.3).
- Seeds for the knockout: group winners in group order, then runners-up; separation by group overrides seed tiers.
- `red` card suspends the match until the referee disqualifies (abandon) or resumes (undo the red card);
  `match.abandoned` is undoable; `result.corrected` carries any outcome kind.
- Joint third place when there is no third-place fixture.
- Domain error codes stay domain-internal; contracts gain codes when modules map them.
- PRNG algorithm left to the builder, pinned by vectors.

## 6. Left to the builder

- Exact internal shapes of `MatchState`/projections beyond the fields named here; file split inside each folder.
- Validation bounds for Elo params and group configs.
- PRNG choice; Berger round construction details as long as the 3.7.5.5 last-round rule holds.

## 7. Done when

- All vectors and tests pass; coverage ≥ 90% on all four metrics; `pnpm lint typecheck test format:check
  depcruise peers check build` green; the bench shows 10,000 matches < 1 s locally.
- The three subpath exports build and are importable by `apps/server` and `apps/web` (typecheck).
- 02/03/05 updated as in §4.7; PR opened from `feat/domain`, CI green.
