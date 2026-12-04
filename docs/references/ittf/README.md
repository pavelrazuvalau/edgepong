# ITTF rule sources

The rules package (`packages/domain`) is checked against the official ITTF documents below. They are **not** stored in
this repository (© International Table Tennis Federation); fetch them from the official source when an audit needs the
exact wording, and check the SHA-256 to be sure it is the edition the code was verified against.

| Document | Official source | Verified edition | SHA-256 of the verified PDF |
|---|---|---|---|
| ITTF Statutes 2026 (effective 1 January 2026). Chapter 2 = Laws of Table Tennis, chapter 3 = Regulations for International Competitions | [documents.ittf.sport](https://documents.ittf.sport/sites/default/files/public/2026-02/2026_Statutes_v1_consolidated_clean.pdf) · [all editions](https://documents.ittf.sport/document?field_document_category_target_id=1245&field_document_type_target_id=All&field_place_value=&items_per_page=50) | 2026, v1 consolidated | `e55780dd20492253992dd6911a232d1a758c9660833672cb3a5d978a147e8671` |
| ITTF Handbook for Match Officials ("HMO") | [ittf.com](https://www.ittf.com/wp-content/uploads/2026/02/HMO-18th-edition-February-2026.pdf) · [Umpires & Referees documents](https://www.ittf.com/committees/umpires-referees/documents/) (also in Russian) | 18th edition, February 2026 | `064e981a6587af182393eb25eacd8cd801dc11f90212abdbf592caffc082d152` |
| ITTF Constitution 2026 (in force since 3 May 2026). Art. 55.4: Statutes 2026 chapters 2–4 remain in force as Rules during the transition | [documents.ittf.sport](https://documents.ittf.sport/sites/default/files/public/2026-08/ITTF-Constitution-2026-.pdf) | 2026 | `d9205826a7c187998fb9588e796f868f9785726346fdf8a440e851f0c3a6704f` |

Notes for agents: `documents.ittf.sport` downloads work with a plain HTTP client; `ittf.com` sits behind a bot check —
ask the user to download the Handbook in a normal browser. Never bypass bot protection.

## What is in this folder

- [`audit-checklist.md`](audit-checklist.md) — the project's own ITTF compliance checklist: every rule the code
  implements, in our words, with clause numbers, where it lives in the code, the evidence that pins it, and the
  decisions we took where ITTF is silent. Use it for any rules audit.

## Keeping it current

ITTF publishes new Statutes every year (usually in February) and occasional Handbook editions. When a new edition
appears: diff the clauses listed in the checklist, update the checklist and the code citations, and record any rule
change in a spec/ADR before changing code. Update the "Verified edition" and hash above.
