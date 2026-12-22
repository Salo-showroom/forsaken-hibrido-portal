import { spawn } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const DEFAULT_SSH_KEY = process.env.FW_VM_SSH_KEY || "H:\\FORSAKEN_HIBRIDO\\Servidor\\llaves\\fw-server-key";
const DEFAULT_KNOWN_HOSTS = process.env.FW_VM_KNOWN_HOSTS || "H:\\FORSAKEN_HIBRIDO\\Servidor\\llaves\\hybrid-known-hosts";
const DEFAULT_VM_HOST = process.env.FW_VM_HOST || "127.0.0.1";
const DEFAULT_VM_PORT = process.env.FW_VM_PORT || "23323";
const DEFAULT_CLIENT_ICONSET = process.env.FW_CLIENT_ICONSET_DIR || "H:\\FORSAKEN_HIBRIDO\\Cliente\\Surfaces\\IconSet";

function runProcess(cmd, args, stdinText, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: false, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error("BRIDGE_TIMEOUT"));
    }, timeoutMs);
    child.stdout.on("data", d => { out += d.toString("utf8"); });
    child.stderr.on("data", d => { err += d.toString("utf8"); });
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(err.trim() || `EXIT_${code}`));
      resolve(out.trim());
    });
    child.stdin.end(stdinText || "");
  });
}

async function runPythonAtlas(root, payload) {
  const scriptPath = join(root, "build-guild-atlas.py");
  const bins = process.platform === "win32" ? [["py", ["-3.13", scriptPath]], ["python", [scriptPath]]] : [["python3", [scriptPath]]];
  let lastErr = null;
  for (const [bin, args] of bins) {
    try {
      const out = await runProcess(bin, args, JSON.stringify(payload), 20000);
      return JSON.parse(out.split(/\r?\n/).pop());
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("PYTHON_UNAVAILABLE");
}

export function createVmGuildBridge() {
  return async payload => {
    const args = [
      "-i", DEFAULT_SSH_KEY,
      "-o", `UserKnownHostsFile=${DEFAULT_KNOWN_HOSTS}`,
      "-o", "StrictHostKeyChecking=yes",
      "-o", "ConnectTimeout=5",
      "-p", String(DEFAULT_VM_PORT),
      `root@${DEFAULT_VM_HOST}`,
      "python /root/fw-guild-emblem/fw-guild-emblem-svc.py --cli"
    ];
    try {
      const out = await runProcess("ssh", args, JSON.stringify(payload) + "\n", 15000);
      return JSON.parse(out.split(/\r?\n/).pop());
    } catch {
      throw Object.assign(new Error("GUILD_BRIDGE_ERROR"), { status: 503 });
    }
  };
}

export async function loadFwFreePresets(root) {
  const manifestPath = join(root, "public", "emblems", "fwfree", "manifest.json");
  const raw = await readFile(manifestPath, "utf8").catch(() => null);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed.presets) ? parsed.presets : [];
}

async function resolveEmblemImageBase64(root, { presetId, imageDataUrl }) {
  if (presetId) {
    if (!/^fwfree_\d{2}$/.test(presetId)) {
      throw Object.assign(new Error("INVALID_PRESET"), { status: 400 });
    }
    const pngPath = join(root, "public", "emblems", "fwfree", `${presetId}.png`);
    const bytes = await readFile(pngPath).catch(() => null);
    if (!bytes) throw Object.assign(new Error("INVALID_PRESET"), { status: 400 });
    return bytes.toString("base64");
  }
  if (typeof imageDataUrl === "string" && imageDataUrl.trim()) {
    const match = imageDataUrl.trim().match(/^data:image\/(png|jpeg|jpg|webp|bmp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) throw Object.assign(new Error("INVALID_IMAGE"), { status: 400 });
    if (match[2].length > 7200000) throw Object.assign(new Error("IMAGE_TOO_LARGE"), { status: 400 });
    let norm;
    try {
      norm = await runPythonAtlas(root, { mode: "normalize", image_b64: match[2] });
    } catch {
      throw Object.assign(new Error("INVALID_IMAGE"), { status: 400 });
    }
    if (!norm?.ok || !norm.image_b64) throw Object.assign(new Error("INVALID_IMAGE"), { status: 400 });
    return norm.image_b64;
  }
  throw Object.assign(new Error("EMBLEM_IMAGE_REQUIRED"), { status: 400 });
}

export function createGuildEmblemManager(root, dataDir, options = {}) {
  const bridge = options.bridge || createVmGuildBridge();
  const clientIconSetDir = options.clientIconSetDir ?? DEFAULT_CLIENT_ICONSET;
  const atlasCacheDir = join(dataDir, "guild-emblems", "atlas");
  let lastBuiltAtlasVersion = -1;
  let syncChain = Promise.resolve();

  function syncAtlasIfNeeded(state, force = false) {
    const run = async () => {
      const ver = Number(state?.atlas_version || 0);
      if (!force && ver === lastBuiltAtlasVersion) return null;
      await mkdir(atlasCacheDir, { recursive: true });
      const outDirs = [atlasCacheDir];
      if (clientIconSetDir) outDirs.push(clientIconSetDir);
      const res = await runPythonAtlas(root, {
        mode: "build_atlas",
        active_emblems: state?.active_emblems || {},
        alliance_emblems: state?.alliance_emblems || {},
        out_dirs: outDirs,
        server_ids: [2, 1, 10],
      });
      lastBuiltAtlasVersion = ver;
      return res;
    };
    const next = syncChain.then(run, run);
    syncChain = next.catch(() => {});
    return next;
  }

  return {
    atlasCacheDir,
    async listPresets() {
      return loadFwFreePresets(root);
    },
    async listGuilds() {
      const state = await bridge({ action: "list_guilds" });
      if (!state?.ok) throw Object.assign(new Error(state?.error || "GUILD_BRIDGE_ERROR"), { status: 503 });
      await syncAtlasIfNeeded(state, false).catch(() => {});
      return state;
    },
    async submitRequest(input, requestedBy, isAdmin = false) {
      const kid = Number(input?.kid || 0);
      if (!Number.isSafeInteger(kid) || kid <= 0) throw Object.assign(new Error("INVALID_GUILD"), { status: 400 });
      const kind = input?.kind === "alliance" ? "alliance" : "guild";
      const partnerKid = kind === "alliance" ? Number(input?.partnerKid || input?.partner_kid || 0) : 0;
      if (kind === "alliance" && (!Number.isSafeInteger(partnerKid) || partnerKid <= 0)) {
        throw Object.assign(new Error("PARTNER_GUILD_REQUIRED"), { status: 400 });
      }
      const image_b64 = await resolveEmblemImageBase64(root, {
        presetId: input?.presetId || input?.preset_id || "",
        imageDataUrl: input?.imageDataUrl || input?.image || "",
      });
      const res = await bridge({
        action: "create_request",
        kind,
        kid,
        partner_kid: partnerKid,
        image_b64,
        preset_id: input?.presetId || input?.preset_id || "",
        requested_by: requestedBy || "web",
        admin_override: Boolean(isAdmin && input?.adminOverride),
      });
      if (!res?.ok) throw Object.assign(new Error(res?.error || "REQUEST_FAILED"), { status: 400 });
      return res;
    },
    async decideRequest(input, isAdmin = false) {
      const reqId = Number(input?.requestId || input?.request_id || 0);
      if (!Number.isSafeInteger(reqId) || reqId <= 0) throw Object.assign(new Error("INVALID_REQUEST"), { status: 400 });
      const res = await bridge({
        action: "decide_request",
        request_id: reqId,
        accept: !!input?.accept,
        role_id: Number(input?.roleId || 0),
        admin_override: !!isAdmin,
      });
      if (!res?.ok) throw Object.assign(new Error(res?.error || "DECIDE_FAILED"), { status: 400 });
      const latest = await bridge({ action: "list_guilds" });
      let atlas = null;
      if (latest?.ok) {
        atlas = await syncAtlasIfNeeded(latest, true).catch(() => null);
      }
      return { ...res, atlas };
    },
    async forceRebuildAtlas() {
      const latest = await bridge({ action: "list_guilds" });
      if (!latest?.ok) throw Object.assign(new Error("GUILD_BRIDGE_ERROR"), { status: 503 });
      return syncAtlasIfNeeded(latest, true);
    },
    startAutoSync(intervalMs = 5000) {
      let busy = false;
      const runPoll = async () => {
        if (busy) return;
        busy = true;
        try {
          const state = await bridge({ action: "list_guilds" });
          if (state?.ok) await syncAtlasIfNeeded(state, false);
        } catch {}
        finally { busy = false; }
      };
      runPoll();
      const t = setInterval(runPoll, intervalMs);
      t?.unref?.();
      return t;
    },
  };
}
