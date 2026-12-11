# EdgePong

Self-hosted table-tennis app: leagues, Elo, tournaments, live scorer/scoreboard, passwordless device-key auth.
Stack: TypeScript pnpm monorepo — NestJS (Fastify) + Drizzle/SQLite server, React + Vite PWA + Capacitor client,
shared `@edgepong/domain` and `@edgepong/contracts`.

## Source of truth

Read the relevant doc before designing or changing anything; never reopen a decision recorded there
without proposing a new ADR.

| Need | Read |
|---|---|
| What to build, requirement IDs (`AUTH-3`, `MT-1`, …), roadmap phases | `docs/02-prd.md` |
| Why this stack | `docs/01-stack.md`, `docs/adr/` |
| Module layout, boundaries, extension points | `docs/03-architecture.md` |
| Auth protocol | `docs/04-auth.md` |
| Live scoring / WS protocol | `docs/05-live-scoring.md` |
| Code rules (mandatory) | `docs/06-engineering-rules.md` |
| Logging, error codes, redaction, diagnostics | `docs/07-observability.md` |
| ITTF rules: official sources and the audit checklist | `docs/references/ittf/` |

## Workflow (Superpowers)

This project relies on the **Superpowers** plugin (`claude plugin install superpowers@anthropic-plugin-directory`).
Invoke its skills by name at each step — `superpowers:brainstorming` → `superpowers:writing-plans` →
`superpowers:subagent-driven-development` or `superpowers:executing-plans` (with
`superpowers:test-driven-development`) → `superpowers:requesting-code-review` →
`superpowers:verification-before-completion` → `superpowers:finishing-a-development-branch`;
`superpowers:systematic-debugging` for any bug or failing test. If the plugin is missing, stop and ask
to install it rather than improvising the workflow.

- **One roadmap phase or feature = one spec + one plan.** Brainstorm per sub-project, not for the whole product.
  Brainstorming starts from the PRD/ADRs: confirm and refine what is decided, ask only about real gaps.
- **Specs** go to `docs/specs/YYYY-MM-DD-<topic>-design.md`; **plans** to `docs/plans/YYYY-MM-DD-<feature>.md`.
  Reference PRD requirement IDs in both.
- **Git:** work on a feature branch in this checkout (`feat/<topic>`, `fix/<topic>`, `docs/<topic>`).
  **Do not create git worktrees.**
- **Execution mode** — propose per plan, the user confirms: subagent-driven-development for large
  multi-module work (e.g. a roadmap phase); executing-plans inline for small changes.
- TDD for all behavior code: every test is seen failing first for the right reason, failure paths are
  tested explicitly, tests are deterministic (no real time/random/network, no retries) — `06` §5.
  verification-before-completion before claiming anything works.
- **PR gate** (before every merge, CI green): `/code-review high <PR#>` + pr-review-toolkit `silent-failure-hunter` and
  `comment-analyzer` scoped to `git diff main...<branch>`; add `type-design-analyzer` when public types change,
  `/security-review` in security phases. Triage with `superpowers:receiving-code-review`, fix in the same PR, merge
  only with the user's OK — except Renovate's non-major updates, which automerge on green CI (`renovate.json`;
  majors, 0.x, Actions and security PRs take the gate; before pushing to a Renovate PR, `gh pr merge --disable-auto`).
  Never run `code-simplifier` or `--fix` automatically.
- UI work (scorer, scoreboard, brackets): use the frontend-design skill to fix a visual direction in a
  spec before building screens; check results in a real browser via the Playwright MCP.

## Keeping docs alive

- Living docs (`docs/01…07`) describe the system as it is: a change to behavior, contracts, module
  boundaries or the stack updates the affected doc **in the same commit**.
- A changed decision gets a new ADR (`docs/adr/NNNN-*.md`, `Supersedes ADR-NNNN`); accepted ADRs are not edited.
- A new requirement gets an ID in `docs/02-prd.md` before it is specified.
- Specs and plans are snapshots: do not edit them after their plan is executed; supersede with a new spec.
- Keep this file short (it loads every session). Area-specific rules go into nested
  `apps/server/CLAUDE.md` / `apps/web/CLAUDE.md` / `packages/*/CLAUDE.md` once those exist.

## Code rules (summary — full list in `docs/06-engineering-rules.md`)

- Size limits are warnings (file > 300 lines, function > 60): on a new warning, split by responsibility or
  state why the file stays whole — never split mechanically. One command/query per file is a hard rule.
- `packages/domain`: pure TS, zero dependencies. Server `domain/` and `application/` layers: no `@nestjs/*`, no `drizzle-orm`.
- Cross-module access only via `modules/<x>/index.ts` or domain events. No cycles.
- DTOs and WS messages only as Zod schemas from `@edgepong/contracts`; no `any`.
- Client follows Feature-Sliced Design; import a slice only through its `index.ts`.
- New tournament formats, rating formulas, authenticators: register a strategy, never add a `switch` to the core.
- Repository text is English only (code, docs, specs, plans, mock-ups, commits); exceptions: i18n locale files and
  deliberate non-Latin rendering test data — `06` §4.
- Commits: [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), scope = module/package; cite requirement IDs where relevant.

## Commands

Node 26 (`nvm use`), pnpm at the `packageManager` version (`npm i -g pnpm@<version>`; corepack is not bundled with Node 26).

| Task | Command |
|---|---|
| Install | `nvm use && pnpm install` |
| Dev (server :3000 + Vite :5173, open :5173) | `pnpm dev` |
| Check | `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm format:check` · `pnpm depcruise` · `pnpm peers check` |
| Build | `pnpm build` |
| Catalog (component stories) | `pnpm --filter @edgepong/web catalog:dev` · tests `e2e/scripts/catalog-in-container.sh` (Docker; snapshots only there) |
| Image | `docker build -f infra/docker/Dockerfile --build-arg APP_VERSION=0.0.0+local -t edgepong:ci .` |
| Run the image | `docker compose -f infra/compose.yml up -d` |
| e2e | `infra/dev/README.md` (compose up, trust CA, `pnpm --filter @edgepong/e2e e2e`, `down -v`) |
| LAN HTTPS | `infra/dev/mkcert.sh` |

## Tooling

- GitHub: use the authorized `gh` CLI (PRs, issues, and reading sources of libraries or similar projects).
