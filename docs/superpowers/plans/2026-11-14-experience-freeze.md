# Experience Freeze Implementation Plan

> **For agentic workers:** Implement natively in this session, one task at a time. Do not delegate; the session disallows subagents.

**Goal:** Add a separate XP freeze control to character tab C with a persistent one-hour server cooldown.

**Architecture:** The C panel sends the desired frozen state for the authenticated character. The realm obtains the current level and XP from that character, persists the flag and next-toggle timestamp with the role, and returns the saved state and progression through the normal server-to-client update. Gate ordinary character XP in `gplayer_imp::IncExp`, which is also called by quest rewards outside `ReceiveExp`. Block the automatic Ertheia prayer promotion while frozen and preserve its eligibility for a later prayer. The installed v260 executable has `IncExp` in its internal symbols. The installed skill library alone cannot replace that routine through dynamic linking. Validate the server integration against the actual executable before installing it.

**Tech Stack:** Existing Forsaken C++ game server, existing C++ client UI source and packed interface/script resources.

**Spec:** `H:/FW_Hibrido/Web/portal/docs/superpowers/specs/2026-11-14-forsaken-publico-design.md`

## Global Constraints

- Keep all work and backups on H: or I:; do not write project files to C:.
- Do not reuse `Btn_Exp`; it opens the Experience Orb.
- Enforce freeze and the 60-minute cooldown on the server, including after reconnect.
- Preserve old player records when extending `player_var_data`.
- No automated tests are added or run in this session; compile and leave a short in-game check for the user.

## Review Focus

- Check monsters, quests, XP items, and direct level promotions. While frozen, return zero character XP before consuming XP recovery or adding to the daily XP counter.
- SP and unrelated rewards must continue while XP is frozen.
- Old records without the new data must load as unfrozen and with no cooldown.
- Relogging or restarting the client must not bypass the one-hour cooldown.
- Both Spanish and English interface packages must show the same separate control.

---

### Task 1: Recover the complete client dialog resources

**Files:**
- Read: `H:/FW_Hibrido/Trabajo_C/Hibrido/Razas/Profesiones/Integracion/Cliente/DlgCharacter.cpp`
- Read: `I:/FW_Hibrido_Trabajo/Pruebas/Cliente/Idiomas/es/resources/interfaces.pck`
- Read: `I:/FW_Hibrido_Trabajo/Pruebas/Cliente/Idiomas/en/resources/interfaces.pck`
- Read: matching `script.pck` files and the existing pack/unpack tools under `I:/FW_Hibrido_Trabajo/Pruebas/Cliente/tools`

- [ ] Identify the active `Win_Character` layouts and script callbacks in both languages; keep originals and stage extracted files only under H:/I:.
- [ ] Stop if the package tools cannot preserve unrelated records; do not hand-edit packed binaries.

### Task 2: Implement server state and command

**Files:**
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wgame_20131107/gs/player.h`
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wgame_20131107/gs/player.cpp`
- Modify: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wgame_20131107/gs/player_imp.h`
- Modify: the matching client/server RPC declarations and generated protocol registration in the same source tree

- [ ] Add versioned player state for freeze and next permitted toggle without invalidating older serialized records.
- [ ] Add one client-to-server toggle request and one authoritative state/cooldown response using the existing RPC pattern.
- [ ] At `gplayer_imp::IncExp`, return zero granted XP and zero makeup XP before applying XP modifiers or changing character progression. Keep SP and other rewards in the normal callers.
- [ ] Gate the Ertheia prayer shortcut before it writes XP or calls the level-up routine. Load the freeze state before processing any eligible XP award at login.
- [ ] Enforce a 3600-second toggle cooldown on server time and persist it across reconnect.
- [ ] Compile the game server and record the output in H:.

### Task 3: Add the C-tab control

**Files:**
- Modify: `H:/FW_Hibrido/Trabajo_C/Hibrido/Razas/Profesiones/Integracion/Cliente/DlgCharacter.cpp`
- Modify: Spanish and English `interfaces.pck` and `script.pck` staged from the active client
- Modify: the matching client RPC registration/source files in the client integration tree

- [ ] Add a separate toggle control and status text; leave the Experience Orb command intact.
- [ ] Send the desired toggle state only. On confirmation and login, load the state, remaining cooldown, current level and XP from the server so the button and XP bar agree. Resume awarding future XP normally after unfreezing.
- [ ] Build the client with the existing SDK, package both languages, and install only while the client is closed.
- [ ] Leave the user a short check: toggle on, confirm XP stops, relog, and confirm the cooldown remains.
