# Oracle Portal and Playable Accounts Implementation Plan

> **For agentic workers:** Implement natively in this session, one task at a time. Do not delegate; the session disallows subagents.

**Goal:** Publish the existing Forsaken Híbrido portal and let email-verified registrations create real, secure realm accounts on Oracle.

**Architecture:** Keep the Node 24 + SQLite portal and the game realm on the same Oracle VM. Add a private, persistent game-account registry read by `gauthd`; only the portal may create or reset entries after verified mail or administrator approval. Use HTTPS and a free subdomain. Do not expose `gauthd` or the registry to the public network.

**Tech Stack:** Node 24, built-in `node:sqlite`, existing Nodemailer dependency, Forsaken C++ `gauthd`/`gdeliveryd`, Oracle Cloud Free Linux VM.

**Spec:** `H:/FW_Hibrido/Web/portal/docs/superpowers/specs/2026-11-14-forsaken-publico-design.md`

## Global Constraints

- Keep all work and backups on H: or I:; do not write project files to C:.
- Never overwrite `I:/FW_Hibrido_Trabajo/Pruebas/Servidor_independiente_20261112.qcow2` during migration.
- Oracle Free architecture and capacity must be confirmed before migration; no guarantee of 200 players.
- A verified email is required before a new game account becomes usable.
- Existing game IDs and characters must be preserved; the administrator approves each ID-to-email link before the player sets a new password.
- No plaintext game passwords in files, spreadsheets, logs, or chat; SMTP/OCI secrets stay in the production environment.
- The current game password protocol must be reproduced exactly; unknown IDs must fail closed rather than fall back to the ID as password.
- No automated tests are added or run in this session; use successful builds and the user's requested game check for verification.

## Review Focus

- Duplicate IDs or concurrent registrations must not allocate the same divisible-by-16 game ID.
- Mail failure or unverified email must never activate a game account.
- Unknown or disabled game IDs must be rejected by `gauthd`.
- An admin link must not attach an existing character account to an unverified or unapproved email.
- A failed migration must leave the I: test realm and its original data usable.

---

### Task 1: Confirm Oracle and realm migration inputs

**Files:**
- Read: `I:/FW_Hibrido_Trabajo/Pruebas/INICIAR_REINO_PRUEBAS.ps1`
- Read: `I:/FW_Hibrido_Trabajo/Pruebas/Servidor_independiente_20261112.qcow2`
- Read: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wnet_20131107/gauthd/gauthd.conf`
- Create: `H:/FW_Hibrido/Web/portal/docs/superpowers/plans/Oracle-estado.md`

- [ ] Check the OCI console session and identify a Free Linux shape with a supported CPU architecture; stop if only an incompatible or paid shape is available.
- [ ] Obtain an operator-authorized way to read the guest database and runtime configuration without copying a live QCOW2 unsafely.
- [ ] Export the existing user IDs and their character mapping to H:/I:; confirm the copy/hash and leave the active I: disk unchanged.
- [ ] Record the exact public game ports from the current realm configuration; expose only those and HTTPS.

### Task 2: Add persistent game authentication

**Files:**
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wnet_20131107/gauthd/gquerypasswd.hrp`
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wnet_20131107/gauthd/gauthserver.hpp`
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wnet_20131107/gauthd/gauthserver.cpp`
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wnet_20131107/gauthd/gauthd.conf`
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wnet_20131107/gauthd/Makefile`

- [ ] Trace the production client's password challenge and confirm the stored verifier format before changing authentication.
- [ ] Replace the default ID-derived response in `GQueryPasswd::Server` with a lookup in a root-owned registry; reject missing, malformed, and disabled records.
- [ ] Add a configured registry path and load/lookup behavior that works for concurrent logins and atomically replaced files.
- [ ] Import existing IDs with accounts disabled for public login until each is approved and assigned a new verified password.
- [ ] Compile `gauthd` with the existing server toolchain and record the build result under H:.

### Task 3: Connect verified portal registrations to game accounts

**Files:**
- Modify: `H:/FW_Hibrido/Web/portal/server.mjs`
- Modify: `H:/FW_Hibrido/Web/portal/src/account.jsx`
- Modify: `H:/FW_Hibrido/Web/portal/src/admin.jsx`
- Modify: `H:/FW_Hibrido/Web/portal/src/copy.js`
- Modify: `H:/FW_Hibrido/Web/portal/.env.example`
- Modify: `H:/FW_Hibrido/Web/portal/README.md`

- [ ] Extend the existing verification flow so successful verification provisions one valid game ID and a protocol-compatible password verifier; only report success after the registry update succeeds.
- [ ] Display the numeric game ID and the game login instructions after verification; retain the existing portal account and talent-build behavior.
- [ ] Add an administrator action to approve an existing game ID for a verified email and issue a one-use password-reset flow; never expose the server registry in API responses.
- [ ] Reuse existing rate limiting and token expiry; ensure a failed mail or registry write leaves no half-created usable account.
- [ ] Document the selected Gmail/Outlook settings, HTTPS setup, registry permissions, backup, and rollback without including secrets.

### Task 4: Deploy the portal and realm to Oracle

**Files:**
- Create: `H:/FW_Hibrido/Web/portal/deploy/` scripts and service configuration
- Modify: `H:/FW_Hibrido/Web/portal/.env.example`

- [ ] Provision only the selected free instance after the user supplies an authenticated OCI console session; do not create paid resources.
- [ ] Install the realm and portal from verified H:/I: artifacts; restore game data from the confirmed export, not from a live QCOW2 copy.
- [ ] Configure HTTPS on a stable free subdomain, SMTP secrets outside the checkout, private auth registry permissions, and only required network ports.
- [ ] Start services on the VM and confirm the public portal, mail verification, a new game login, an approved legacy account, and the editable client download link.
- [ ] If the free VM cannot run the server or lacks required resources, stop before public registration and preserve the current test realm.
