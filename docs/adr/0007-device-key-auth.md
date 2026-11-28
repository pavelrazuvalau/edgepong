# ADR-0007: Passwordless sign-in with device keys

- **Status:** Accepted · 2026-11-28

## Context

Users don't want passwords or email registration. We need multiple devices, a file backup and recovery
via the admin. The service is reachable from the internet over HTTPS (WebCrypto works only in a
secure context).

## Decision

- Each device generates its own **Ed25519** key pair (fallback ES256). The **private key** is created
  non-extractable and never leaves the device (IndexedDB); only the **public key** is sent to the server,
  which stores public keys only.
- The one-time invite code is not a key: it is a single-use permission to **enroll** — to bind a new
  device's public key to an account (new or existing). Enrollment = the device signs a server challenge
  with its new private key (proof of possession) and sends the signature, the public key and the code;
  the server checks all three, stores the public key and burns the code. The code is 60 bits, kept as SHA-256.
- Sign-in signs a single-use server challenge → opaque session (Bearer, 12 h); the token is kept only in
  client memory.
- Backup is a separate recovery key encrypted with a passphrase (Argon2id + AES-GCM).
  It only grants the right to register a new device.
- Device fingerprinting is not used as a security factor.

Details: [04-auth.md](../04-auth.md).

## Consequences

- ➕ A database leak does not allow sign-in; revoking one device is instant and isolated.
- ➕ Works the same on Web, Android (Capacitor) and iOS (PWA).
- ➖ Clearing browser storage = losing the key on that device (mitigated by `storage.persist()`,
  PWA installation, the recovery file and admin invites).
- ➖ XSS is the main residual risk, as in any web app with sessions: an injected script cannot steal the
  key, but while it runs it can act as the user — and could make access persistent by enrolling an
  attacker device or replacing the recovery key. Mitigated by preventing XSS (strict CSP with Trusted
  Types, no HTML rendering of user content) and by making persistence visible (every new device and
  recovery-key change is notified to all devices and audited, one-tap revoke). See 04-auth §6.

## Alternatives considered

WebAuthn/passkeys (planned for v1.x as an additional authenticator; not chosen as primary because of
syncing through Google/Apple and no file backup), an exportable shared key (theft can't be contained),
fingerprinting (unstable, spoofable), JWT (revocation is not instant).
