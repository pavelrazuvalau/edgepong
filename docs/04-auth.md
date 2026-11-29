# 04. Passwordless authentication (device keys)

## 1. Model

- An **account** (`User`) has 1..N **devices** (`Device`). Each device has its own key pair.
- The device's private key is **non-extractable** (`extractable: false`) and stored in IndexedDB as a
  `CryptoKey` (in Capacitor — in the WebView's IndexedDB; hardware Android Keystore is v1.x).
  Not even the app's own code can read it — only use it to sign.
- The server stores public keys only. A database leak does not let anyone sign in.
- The **recovery key** is a separate key pair per account; its private part exists only in an
  encrypted file kept by the user. It **does not grant a session** — only the right to register a new device.
- "Device characteristics" are used **only as a label** in the device list
  ("Chrome · Android · Pixel 8"), never as a security factor: fingerprints are unstable and spoofable.

| Parameter | Value |
|---|---|
| Signature algorithm | **Ed25519** (WebCrypto: Chrome 137+, Firefox 129+, Safari 17+); fallback **ECDSA P-256 (ES256)** |
| Server-side verification | `node:crypto` `verify()` — no third-party libraries |
| Invite code | 60 bits, Crockford Base32, shaped like `K7Q4-9XMP-2DHA`; stored as SHA-256; single use, or `max_uses` for group invites |
| Invite TTL | single-use account invite — 72 h; group invite — ≤ 3 days; add device — 10 min; admin-issued recovery — 24 h |
| Challenge (nonce) | 32 bytes, 60 s TTL, single use |
| Session | opaque 256-bit token, SHA-256 in the DB; 12 h TTL; sent as `Authorization: Bearer` |
| Recovery file | Argon2id (m = 64 MiB, t = 3, p = 1) → AES-256-GCM; passphrase ≥ 12 characters |

## 2. Rationale

- **Bearer, not cookies.** The Capacitor app runs on origin `https://localhost`, so cookies to the
  server would be third-party. Bearer works identically on Web and APK and rules out CSRF.
- **The token lives in memory only.** Signing in by signature is silent and instant, so after a reload
  the app simply signs a new challenge. Nothing secret sits in `localStorage`.
- **Opaque sessions, not JWT.** Revoking a device must take effect immediately; an indexed lookup in
  SQLite costs nothing. JWT would only add a window in which a revoked token stays valid.
- **A passphrase, not a PIN.** The file can be attacked offline, where server rate limits do not help.
  A 6-digit PIN (10⁶ options) is brute-forceable even with Argon2id. The client suggests a generated
  4–5-word passphrase.
- **One key per device, not a shared key.** A compromised device is revoked in isolation.

## 3. Signed messages

Every signature covers canonical text with domain separation (`packages/auth-protocol`), so a
signature made for one purpose cannot be reused for another:

```
edgepong-auth-v1
purpose: <register | login | recover | add-recovery-key>
origin: https://edgepong.example.com
nonce: <base64url>
device-public-key: <base64url>          (register, recover)
device-id: <uuid>                       (login)
recovery-key-id: <uuid>                 (recover)
```

## 4. Flows

### 4.0 Finding the server

The web app talks to its own origin. The single universal APK learns the server from the invite:
the QR code and link have the form `https://edgepong.example.com/join#code=K7Q4-9XMP-2DHA`; the in-app
scanner (or a pasted link) yields both the server origin and the code. `edgepong://join?server=…#code=…`
opens the APK directly from a link (no per-domain App Links needed). The app can hold several servers;
keys, sessions and outboxes are stored **per server origin**. The `origin` in every signed message is the
**server's** `PUBLIC_ORIGIN` (not the app's own `https://localhost`). The server's CORS allowlist contains
its own origin plus the Capacitor origins (`https://localhost`, `capacitor://localhost`).

### 4.1 Registration with an invite (new account or new device)

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant S as Server
  Note over C: Code from link /join#code=… (fragment never reaches logs), typed, or QR
  C->>C: generateKey(Ed25519, extractable=false) → store in IndexedDB
  C->>C: navigator.storage.persist()
  C->>S: POST /auth/challenge {purpose: register}
  S-->>C: {nonce, expiresAt}
  C->>S: POST /auth/register {inviteCode, publicKey, alg, deviceLabel, displayName?, nonce, signature}
  S->>S: check: nonce unused, invite valid, signature (proof of possession)
  S->>S: transaction: create User (or take userId from invite) + Device, invite use_count+1, league grants
  S-->>C: {userId, deviceId, session}
  C->>C: later, non-blocking: remind to export a recovery file (if none exists yet)
```

The only thing a new user types is a display name (a nickname is fine).

Invite types (`purpose`) — all issued by the admin, except `device`:
`account` (new user; single-use or group with `max_uses`; optionally grants memberships in chosen
leagues, including private ones), `device` (a new device for one's own account, issued by the user),
`recovery` (the admin restores a user's access). Joining a league after onboarding is not an invite code:
it is an in-app league invitation or a league share link, handled by the `leagues` module, that only
works for signed-in users and never creates an account.

### 4.2 Sign-in (silent)

1. `POST /auth/challenge {purpose: login, deviceId}` → `nonce`.
2. Sign the canonical message with the key from IndexedDB.
3. `POST /auth/session {deviceId, nonce, signature}` → `session` (12 h TTL).
4. 5 minutes before expiry, or on `401 SESSION_EXPIRED`, the client repeats steps 1–3.

WebSocket: the first message after connecting is `auth {session}` (not in the URL — URLs end up in logs).

### 4.3 Adding one's own device

1. On a signed-in device: "Add device" → `POST /me/invites {purpose: device}`.
2. A QR code + code are shown (10-min TTL).
3. The new device goes through flow 4.1 and is bound to the same account.
4. All the account's devices get a "New device added" notification (audit + WS).

### 4.4 Recovery file

**Creation** (in settings or right after registration):

1. The client creates an Ed25519 recovery pair (`extractable: true` — it must be exportable).
2. `PUT /me/recovery-key {publicKey, nonce, signature-by-recovery-key}` under the device session;
   the previous recovery key is revoked (rotation); all of the account's devices are notified and an
   audit entry is written (a silent replacement would be an XSS persistence path).
3. The private key (PKCS#8) is encrypted: `key = Argon2id(passphrase, salt)`, `AES-GCM(key, iv)`.
4. The user saves `edgepong-recovery-<name>-<date>.json`; in-memory references to the key are cleared.

```json
{
  "format": "edgepong-recovery",
  "version": 1,
  "origin": "https://edgepong.example.com",
  "userId": "…",
  "recoveryKeyId": "…",
  "kdf": { "alg": "argon2id", "m": 65536, "t": 3, "p": 1, "salt": "base64url" },
  "cipher": { "alg": "AES-256-GCM", "iv": "base64url", "ciphertext": "base64url" },
  "createdAt": "2026-11-28T12:00:00Z"
}
```

**Recovery** on a new device:

1. Import the file + enter the passphrase → the recovery key is decrypted in memory.
2. Generate a new non-extractable device key.
3. `POST /auth/challenge {purpose: recover}` → `nonce`.
4. `POST /auth/recover {recoveryKeyId, devicePublicKey, alg, deviceLabel, nonce,
   recoverySignature, deviceSignature}` — the recovery-key signature proves possession of the file,
   the device-key signature proves possession of the new key.
5. The server binds the device, writes an audit entry and notifies the other devices;
   the client offers to rotate the recovery key.

### 4.5 All devices and the file are lost

The admin issues a `recovery` invite for the user → flow 4.1 binds a new device to the existing account
(history, rating and roles are kept). Optionally the admin revokes all old devices with one button.

## 5. Revocation and compromise

| Situation | Action | Effect |
|---|---|---|
| Phone lost/stolen | Revoke the device from another device or by the admin | the device's sessions are deleted, its WS connections closed immediately |
| Suspect everything | "Sign out on all devices except this one" | all other devices revoked |
| Recovery file leaked | Rotate the recovery key | the old file becomes useless |
| User left the company | Admin blocks the account | all devices and sessions invalid, history kept |
| Invite reached the wrong person | Revoke the unused invite; a used one is visible in the audit log | |

## 6. Threat model (short)

| Threat | Defense | Residual risk |
|---|---|---|
| Database leak | only public keys and SHA-256 hashes of tokens/invites | none |
| Traffic interception | HTTPS only: TLS at the operator's proxy; the app sends HSTS itself and refuses a non-HTTPS `PUBLIC_ORIGIN` (except localhost) ([ADR-0010](adr/0010-tls-at-operator-proxy.md)) | a misconfigured proxy (e.g. plain HTTP exposed) — mitigated by HSTS and the startup check |
| XSS | **prevent:** CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types edgepong` (single source: `apps/server/src/platform/http/security-headers.ts`, sent on every response together with `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and, for an https `PUBLIC_ORIGIN`, `Strict-Transport-Security`) (one named policy that only admits the service-worker URL; no `default` policy), no `dangerouslySetInnerHTML`, user content (names) rendered as text only; an e2e test asserts the headers. **Contain:** key is non-extractable; new device enrollment and recovery-key changes are notified to all devices and audited with one-tap revoke | while a script runs it can act as the user and try to persist via an attacker device or recovery key — visible and revocable, but real. Likelihood is low (no rich user content) |
| Invite code brute force | 60 bits of entropy, per-IP and global rate limits, short TTL | negligible |
| Group invite leaked | `max_uses`, TTL ≤ 3 days, revocation, usage list in the admin UI (revoke the accounts it created) | strangers may join until the admin notices |
| Signature replay | single-use nonce with 60 s TTL, `origin` (checked against `PUBLIC_ORIGIN`, never request headers) and `purpose` in the message | none |
| Unlocked phone stolen | device revocation; (v1.x) WebAuthn/biometrics as a step-up for admin actions | window until revocation |
| Offline brute force of the recovery file | Argon2id 64 MiB + passphrase ≥ 12 characters | a weak user passphrase (checked with a zxcvbn score) |
| Browser storage cleared | `navigator.storage.persist()`, prompt to install the PWA, recovery file | Safari outside a PWA may wipe data after 7 days of inactivity |

## 7. API (summary)

All REST endpoints live under the `/api` prefix (`/api/auth/challenge`, …); paths below and in the
flows above omit it. Outside `/api` the server serves the SPA, so client routes such as `/admin/invites`
never collide with the API; `/healthz`, `/readyz` and `/ws` stay at the root.

| Method | Path | Access |
|---|---|---|
| POST | `/auth/challenge` | public, rate limited |
| POST | `/auth/register` | public (invite), rate limited |
| POST | `/auth/session` | public (signature), rate limited |
| POST | `/auth/recover` | public (recovery signature), rate limited |
| POST | `/auth/logout` | session |
| GET/PATCH/DELETE | `/me/devices[/:id]` | session |
| POST | `/me/invites` (`device`) | session |
| PUT | `/me/recovery-key` | session |
| POST/GET/DELETE | `/admin/invites[/:id]` (single-use or group, with league grants) | admin |
| POST | `/admin/users/:id/block`, `/admin/users/:id/devices/revoke-all` | admin |

All request/response schemas live in `packages/contracts/src/identity/*`.
