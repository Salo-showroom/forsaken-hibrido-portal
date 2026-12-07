# Lineage NPC Grounding and Demon Ranger Bow Implementation Plan

> **For agentic workers:** Implement natively in this session, one task at a time. Do not delegate; the session disallows subagents.

**Goal:** Correct the ground placement of Lineage II profession tutors and equip the Demon Ranger NPC with a usable bow.

**Architecture:** Locate the current authoritative world records first, then change only the affected NPC spawn/equipment records. Preserve every original map file and use the native NPC generator parser for data integrity before installing.

**Tech Stack:** Existing NPCGen v23 server data format, C++ `CNPCGenMan` parser, current client/server packages.

**Spec:** `H:/FW_Hibrido/Web/portal/docs/superpowers/specs/2026-11-14-forsaken-publico-design.md`

## Global Constraints

- Keep all work and backups on H: or I:; do not write project files to C:.
- Do not treat the older `installed:false` tutor preparation as proof of current server state.
- Do not adjust vertical coordinates without matching the current map surface.
- Keep the original tutor identities and class services; add only the bow required by Demon Ranger.
- No automated tests are added or run in this session; use native format/build checks and leave visual confirmation to the user.

## Review Focus

- Correct map/instance selection is required before editing any NPC record.
- Each tutor must remain at its original position except for the ground-height correction.
- The NPC must use a bow model/action valid for its race and Ranger class.
- Spanish and English client data must remain aligned if the NPC equipment is client-defined.
- Server startup and unrelated NPC/map records must remain intact after installation.

---

### Task 1: Identify the live tutor and Demon Ranger records

**Files:**
- Read: `H:/FW_Hibrido/Trabajo_C/Hibrido/Razas/Correcciones_20261017M/Preparacion_mapa_tutores.json`
- Read: `H:/FW_Hibrido/Trabajo_C/Hibrido/Razas/Correcciones_20261016I/Tutores.json`
- Read: current map data under `H:/FW_Hibrido/Trabajo_C/Hibrido/ContinenteLineage/Registro/`
- Read: `I:/FW_Hibrido_Trabajo/Fuentes_Servidor_Corregido/wgame_20131107/gs/template/npcgendata.h` and `npcgendata.cpp`

- [ ] Match the live server's map/precinct IDs to the current H: source files and confirm the exact tutor and Demon Ranger IDs.
- [ ] Compare the old staged files to the live source and discard any stale edits from the install candidate.
- [ ] Determine each tutor's terrain elevation and the Demon Ranger's current equipment/weapon action.

### Task 2: Correct only confirmed records

**Files:**
- Modify: only the identified `npcgen.data` files under `H:/FW_Hibrido/Trabajo_C/Hibrido/ContinenteLineage/Registro/`
- Modify if required: the exact NPC equipment/weapon record and matching language package files under H:/I:
- Create: timestamped original backups and a change manifest under H:

- [ ] Adjust only tutor height fields to the sampled ground elevation; preserve X/Z, rotation, path, services, and all unrelated NPC records.
- [ ] Add the bow to the identified Demon Ranger record and confirm the model/action references resolve in the installed client data.
- [ ] Load each edited NPCGen file with the native parser and compare record counts plus unchanged-record hashes/fields.
- [ ] Install with the server and client closed; restart the realm and leave the user a visual check for tutor footing and the bow.
