# Specs

Design documents for individual features and roadmap phases, produced by brainstorming.

- Name: `YYYY-MM-DD-<topic>-design.md`.
- Reference the PRD requirement IDs the spec covers and the ADRs it relies on.
- Snapshot: once its plan has been executed, a spec is not edited — a later change gets a new spec.
  Durable outcomes (contracts, boundaries, decisions) are moved into the living docs and ADRs.

## Index

A later spec that changes an earlier one names it under **Supersedes**; the earlier one is left as written. For the
rules as they are now, read the living docs (`docs/01…07`) and, for ITTF rules, the
[audit checklist](../references/ittf/audit-checklist.md) — not this chain.

| Spec | Phase / topic | Superseded in part by |
|---|---|---|
| [2026-11-29-monorepo-skeleton-design](2026-11-29-monorepo-skeleton-design.md) | Phase 2: monorepo skeleton | — |
| [2026-11-29-domain-design](2026-11-29-domain-design.md) | Phase 3: `packages/domain` | 2026-12-01 (§4.3, §4.5) |
| [2026-12-01-ittf-compliance-design](2026-12-01-ittf-compliance-design.md) | Phase 3 addendum: ITTF compliance corrections | 2026-12-04 (§2 expedite row, §3 intro) |
| [2026-12-04-ittf-compliance-followups-design](2026-12-04-ittf-compliance-followups-design.md) | Phase 3 addendum 2: follow-ups from the PR #10 review | — |
| [2026-12-04-app-core-4a-design](2026-12-04-app-core-4a-design.md) | Phase 4a: app core — players, leagues, matches, rating; IndexedDB store | — |
| [2026-12-05-app-core-4b-design](2026-12-05-app-core-4b-design.md) | Phase 4b: app core — tournaments, export/import; IndexedDB schema v2 | — |
| [2026-12-10-design-system-design](2026-12-10-design-system-design.md) | Phase 5: visual language, design system, key flows, thin prototype | 2026-12-12 (§7.1 court half, §4.5 scorer names) |
| [2026-12-12-scorer-type-scale-design](2026-12-12-scorer-type-scale-design.md) | Fix: scorer court names and games chip readable from the table | — |
