import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

import { createPortal } from "../server.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

test("security hardening blocks source leaks, path traversal, malformed URIs, and privilege escalation", async () => {
  const testBase = join(rootDir, "data", "test-runs");
  await mkdir(testBase, { recursive: true });
  const tmp = await mkdtemp(join(testBase, "sec-"));
  const updatesDir = join(tmp, "updates");
  await mkdir(join(updatesDir, "files", "update"), { recursive: true });
  await writeFile(join(updatesDir, ".hash_cache.json"), '{"secret":"no"}');
  await writeFile(join(updatesDir, "files", "update", "ok.txt"), "hello");

  const portal = await createPortal({
    dataDir: join(tmp, "data"),
    updatesDir,
    origin: "http://127.0.0.1:0",
    mailMode: "local",
    realm: null,
    deliverLeaves: null,
    requireEmailVerification: false,
    allowPortalOnlyReg: true,
    guildBridge: async () => ({ ok: true, guilds: [], requests: [], atlas_version: 0 }),
  });

  await new Promise(r => portal.server.listen(0, "127.0.0.1", r));
  const { port } = portal.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Source code / .env / DB / hash cache cannot be read
    for (const p of [
      "/server.mjs",
      "/.env",
      "/data/portal.sqlite",
      "/../server.mjs",
      "/%2e%2e/server.mjs",
      "/%E0%A4%A",
      "/updates/files/../../.env",
      "/updates/files/%2e%2e/.hash_cache.json",
      "/updates/files/..%5c.hash_cache.json",
    ]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 404, `Expected 404 for ${p}, got ${res.status}`);
    }

    // 2. Legitimate update file works
    const okFile = await fetch(base + "/updates/files/update/ok.txt");
    assert.equal(okFile.status, 200);
    assert.equal(await okFile.text(), "hello");

    // 3. Unauthenticated access to admin routes returns 403
    for (const [method, path] of [
      ["GET", "/api/admin/users"],
      ["POST", "/api/admin/translate"],
      ["PUT", "/api/admin/content"],
      ["GET", "/api/admin/recharges"],
    ]) {
      const res = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify({ text: "hola" }),
      });
      assert.equal(res.status, 403, `Expected 403 for ${method} ${path}, got ${res.status}`);
    }

    // 4. Registering with role:'admin' still creates a normal player (no privilege escalation)
    const reg = await fetch(base + "/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "normalusr1",
        email: "normal1@example.com",
        password: "SafePassword12345!",
        role: "admin",
      }),
    });
    assert.equal(reg.status, 201);
    const regJson = await reg.json();
    assert.equal(regJson.user.role, "player");

    // 5. Logged-in player still gets 403 on admin endpoint
    const cookie = reg.headers.get("set-cookie")?.split(";")[0] || "";
    const admTry = await fetch(base + "/api/admin/users", { headers: { Cookie: cookie } });
    assert.equal(admTry.status, 403);
  } finally {
    await portal.close();
    await rm(tmp, { recursive: true, force: true });
  }
});
