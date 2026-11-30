# ITTF rule sources

The official ITTF documents the rules package (`packages/domain`) is checked against. Code comments, test
vectors (`packages/domain/src/scoring/__vectors__/ittf-hmo.json`) and `docs/05-live-scoring.md` cite clauses
from these files.

| File | Document | Official source | Retrieved | SHA-256 |
|---|---|---|---|---|
| `ittf-statutes-2026.pdf` | ITTF Statutes 2026 (effective 1 January 2026). Chapter 2 = Laws of Table Tennis, chapter 3 = Regulations for International Competitions | [documents.ittf.sport](https://documents.ittf.sport/sites/default/files/public/2026-02/2026_Statutes_v1_consolidated_clean.pdf) | 2026-11-29 | `e55780dd20492253992dd6911a232d1a758c9660833672cb3a5d978a147e8671` |
| `ittf-handbook-match-officials-18th-2026.pdf` | ITTF Handbook for Match Officials, 18th edition, February 2026 | [ittf.com](https://www.ittf.com/wp-content/uploads/2026/02/HMO-18th-edition-February-2026.pdf) | 2026-11-30 | `064e981a6587af182393eb25eacd8cd801dc11f90212abdbf592caffc082d152` |
| `ittf-constitution-2026.pdf` | ITTF Constitution 2026 (in force since 3 May 2026). Art. 55.4: Statutes 2026 chapters 2–4 remain in force as Rules during the transition | [documents.ittf.sport](https://documents.ittf.sport/sites/default/files/public/2026-08/ITTF-Constitution-2026-.pdf) | 2026-11-30 | `d9205826a7c187998fb9588e796f868f9785726346fdf8a440e851f0c3a6704f` |

## Copyright

These documents are © International Table Tennis Federation and are **not** covered by this repository's MIT
license. They are reproduced unchanged under the ITTF's own notice: "The ITTF encourages the reproduction of
information from the Statutes provided that the source is mentioned" (and the same notice for the Handbook).
Source: ITTF, links above.

## Keeping them current

ITTF publishes new Statutes every year (usually in February) and occasional Handbook editions. When a new edition
appears: add it next to the old one (do not overwrite), diff the clauses the code relies on (Laws 2.11–2.15;
Regulations 3.4.4.2, 3.5.2, 3.6, 3.7.5; Handbook sections 13, 14, 15, 17), update citations, and record any rule
change in a spec/ADR before changing code.
