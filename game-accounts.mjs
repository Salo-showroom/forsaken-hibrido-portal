import {spawn} from "node:child_process";
import {join, isAbsolute} from "node:path";

export const gameName = /^[a-z0-9_-]{4,10}$/;
export const gamePassword = /^[A-Za-z0-9_-]{8,16}$/;

/**
 * Phase 1 / Phase 2 Soul Leaves delivery bridge.
 * In Phase 1 (before Codex delivers the exact MariaDB usecashnow/addcash spec),
 * returns { delivered: false, queued: true } so rewards accumulate safely in SQLite.
 */
export function createLeavesDeliverer(root, config = process.env.FW_GAME_DB_CONFIG) {
  const enabled = process.env.FW_REWARD_ENABLED === "true";
  return async ({ gameId, gameName: targetName, leaves, reason, ref }) => {
    if (!enabled || !config) return { delivered: false, queued: true, reason: "REALM_REWARD_DISABLED" };
    // Phase 2 hook: invoke deploy/realm-rewards.php once MariaDB reward SQL is verified by Codex.
    return { delivered: false, queued: true, reason: "REALM_REWARD_PENDING_PHASE2", gameId, targetName, leaves, ref };
  };
}

export function createRealmConnector(root, config = process.env.FW_GAME_DB_CONFIG) {
  const vmBridge = process.env.FW_VM_REALM_BRIDGE === "true";
  if (!config && !vmBridge) return null;
  if (config && !vmBridge && !isAbsolute(config)) throw Error("FW_GAME_DB_CONFIG must be an absolute path");
  const sshKey = process.env.FW_VM_SSH_KEY || "H:\\FORSAKEN_HIBRIDO\\Servidor\\llaves\\fw-server-key";
  const knownHosts = process.env.FW_VM_KNOWN_HOSTS || "H:\\FORSAKEN_HIBRIDO\\Servidor\\llaves\\hybrid-known-hosts";
  const vmHost = process.env.FW_VM_HOST || "127.0.0.1";
  const vmPort = process.env.FW_VM_PORT || "23323";
  return input => new Promise((resolve, reject) => {
    const cmd = vmBridge ? "ssh" : "php";
    const args = vmBridge
      ? [
          "-i", sshKey,
          "-o", "BatchMode=yes",
          "-o", "ConnectTimeout=5",
          "-o", "StrictHostKeyChecking=yes",
          "-o", `UserKnownHostsFile=${knownHosts}`,
          "-p", String(vmPort),
          `root@${vmHost}`,
          "php /root/fw-portal-accounts.php"
        ]
      : [join(root, "deploy", "realm-accounts.php"), config];
    const request = spawn(cmd, args, {
      shell: false, stdio: ["pipe", "pipe", "ignore"],
      env: vmBridge ? process.env : { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT },
    });
    let result = "";
    const stop = setTimeout(() => request.kill(), 12000);
    request.stdin.on("error", () => request.kill());
    request.stdout.on("data", data => {
      result += data.toString("utf8");
      if (result.length > 2048) request.kill();
    });
    request.once("error", () => {
      clearTimeout(stop);
      reject(Error("REALM_UNAVAILABLE"));
    });
    request.once("close", code => {
      clearTimeout(stop);
      try {
        const reply = JSON.parse(result.trim());
        if (code === 0 && Number.isSafeInteger(reply.id) && reply.id > 0 && gameName.test(reply.name)) {
          return resolve(reply);
        }
        const known = ["REALM_NAME_TAKEN", "REALM_ACCOUNT_NOT_FOUND", "REALM_ACCOUNT_LINKED"];
        reject(Error(known.includes(reply.error) ? reply.error : "REALM_UNAVAILABLE"));
      } catch {
        reject(Error("REALM_UNAVAILABLE"));
      }
    });
    request.stdin.end(JSON.stringify(input));
  });
}
