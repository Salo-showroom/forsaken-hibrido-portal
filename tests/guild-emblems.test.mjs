import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPortal } from "../server.mjs";

function createMockGuildBridge() {
  let nextId = 1;
  const requests = [];
  const active_emblems = {};
  const alliance_emblems = {};
  let atlas_version = 0;
  const guilds = [
    { kid: 4106, name: "Exiled", level: 2, master_roleid: 4106, master_name: "AndroTest", population: 5, members_count: 5, allies: [{ kid: 8202, name: "Valkiria" }] },
    { kid: 8202, name: "Valkiria", level: 2, master_roleid: 8202, master_name: "LiderValk", population: 4, members_count: 4, allies: [{ kid: 4106, name: "Exiled" }] },
  ];
  const pairKey = (a, b) => [Number(a), Number(b)].sort((x, y) => x - y).join("_");

  return async req => {
    if (req.action === "list_guilds") {
      const enriched = guilds.map(g => {
        const ge = active_emblems[String(g.kid)] || null;
        const alliance_options = g.allies.map(al => {
          const pk = pairKey(g.kid, al.kid);
          const partnerHas = !!active_emblems[String(al.kid)];
          return {
            partner_kid: al.kid,
            partner_name: al.name,
            pair_key: pk,
            partner_has_emblem: partnerHas,
            eligible: !!(ge && partnerHas),
            alliance_emblem: alliance_emblems[pk] || null,
          };
        });
        const active_alliance_emblem = alliance_options.find(x => x.alliance_emblem)?.alliance_emblem || null;
        return {
          ...g,
          active_emblem: ge,
          active_alliance_emblem,
          alliance_options,
          pending_requests: requests.filter(r => r.status === "pending" && r.kid === g.kid),
        };
      });
      return { ok: true, guilds: enriched, requests: [...requests].reverse(), active_emblems, alliance_emblems, atlas_version };
    }
    if (req.action === "create_request") {
      const g = guilds.find(x => x.kid === req.kid);
      if (!g) return { ok: false, error: "GUILD_NOT_FOUND" };
      if (req.kind === "alliance") {
        if (!active_emblems[String(req.kid)] || !active_emblems[String(req.partner_kid)]) {
          return { ok: false, error: "BOTH_GUILDS_NEED_EMBLEM" };
        }
      }
      const entry = {
        id: nextId++,
        kind: req.kind,
        kid: req.kid,
        guild_name: g.name,
        master_roleid: g.master_roleid,
        master_name: g.master_name,
        partner_kid: req.partner_kid || 0,
        partner_name: guilds.find(x => x.kid === req.partner_kid)?.name || "",
        image_b64: req.image_b64,
        preset_id: req.preset_id || "",
        status: "pending",
      };
      requests.push(entry);
      return { ok: true, request: entry, message: "Esperando aprobacion del lider en juego" };
    }
    if (req.action === "decide_request") {
      const target = requests.find(r => r.id === req.request_id && r.status === "pending");
      if (!target) return { ok: false, error: "NO_PENDING_REQUEST" };
      if (req.accept) {
        target.status = "approved";
        if (target.kind === "alliance") {
          const pk = pairKey(target.kid, target.partner_kid);
          alliance_emblems[pk] = { pair_key: pk, kids: [target.kid, target.partner_kid].sort((a, b) => a - b), image_b64: target.image_b64 };
        } else {
          active_emblems[String(target.kid)] = { kid: target.kid, guild_name: target.guild_name, image_b64: target.image_b64 };
        }
        atlas_version += 1;
      } else {
        target.status = "rejected";
      }
      return { ok: true, request: target, atlas_version, reply_text: req.accept ? "Aprobado" : "Rechazado" };
    }
    return { ok: false, error: "UNKNOWN" };
  };
}

test("Guild & Alliance emblems approval flow and DDS atlas generation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "fw-guild-test-"));
  const clientDir = join(dir, "client-iconset");
  const portal = await createPortal({
    dataDir: dir,
    origin: "http://127.0.0.1:4199",
    guildBridge: createMockGuildBridge(),
    clientIconSetDir: clientDir,
  });
  await new Promise(r => portal.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${portal.server.address().port}`;
  try {
    // 1. Verify 42 extracted FW Free presets
    const pRes = await fetch(`${base}/api/guilds/presets`).then(r => r.json());
    assert.equal(pRes.presets.length, 42);

    // 2. Setup admin account & login
    const setupRes = await fetch(`${base}/api/admin/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin1", email: "admin@example.com", password: "StrongPassword123!" }),
    });
    assert.equal(setupRes.status, 201);
    const loginResp = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: "admin1", password: "StrongPassword123!" }),
    });
    assert.equal(loginResp.status, 200);
    const cookie = loginResp.headers.get("set-cookie").split(";")[0];

    // 3. Request emblem for Exiled (4106) -> must stay pending until approved!
    const r1 = await fetch(`${base}/api/guilds/emblems/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ kind: "guild", kid: 4106, presetId: "fwfree_01" }),
    }).then(r => r.json());
    assert.equal(r1.ok, true);
    assert.equal(r1.request.status, "pending");

    // 4. Alliance emblem before both guilds have active emblems -> must fail!
    const badAlly = await fetch(`${base}/api/guilds/emblems/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ kind: "alliance", kid: 4106, partnerKid: 8202, presetId: "fwfree_05" }),
    });
    assert.equal(badAlly.status, 400);

    // 5. Approve Exiled (4106), then request & approve Valkiria (8202)
    const d1 = await fetch(`${base}/api/admin/guilds/emblems/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ requestId: r1.request.id, accept: true }),
    }).then(r => r.json());
    assert.equal(d1.ok, true);
    assert.equal(d1.atlas.guild_count, 1);

    const r2 = await fetch(`${base}/api/guilds/emblems/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ kind: "guild", kid: 8202, presetId: "fwfree_02" }),
    }).then(r => r.json());
    await fetch(`${base}/api/admin/guilds/emblems/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ requestId: r2.request.id, accept: true }),
    });

    // 6. Now request & approve Alliance Emblem for Exiled + Valkiria!
    const rAlly = await fetch(`${base}/api/guilds/emblems/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ kind: "alliance", kid: 4106, partnerKid: 8202, presetId: "fwfree_10" }),
    }).then(r => r.json());
    assert.equal(rAlly.ok, true);
    const dAlly = await fetch(`${base}/api/admin/guilds/emblems/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ requestId: rAlly.request.id, accept: true }),
    }).then(r => r.json());
    assert.equal(dAlly.ok, true);
    assert.equal(dAlly.atlas.guild_count, 2);
    assert.equal(dAlly.atlas.alliance_count, 2);

    // 7. Verify generated IconList_Guild2.dds (DDS header!) & IconList_Guild2.txt (68x32 double-size cells + 2_4106.dds & 2_8202.dds!)
    const txt = await readFile(join(clientDir, "IconList_Guild2.txt"), "ascii");
    assert.match(txt, /^68\r\n32\r\n/);
    assert.match(txt, /2_4106\.dds/);
    assert.match(txt, /2_8202\.dds/);
    const dds = await readFile(join(clientDir, "IconList_Guild2.dds"));
    assert.equal(dds.subarray(0, 4).toString("ascii"), "DDS ");
  } finally {
    await portal.close();
    await rm(dir, { recursive: true, force: true });
  }
});
