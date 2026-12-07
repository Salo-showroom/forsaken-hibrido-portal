#!/usr/bin/env node
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { initExtendedSchema, generateVoteRef } from "../portal-store.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const readArg = name => {
  const idx = args.indexOf("--" + name);
  return idx >= 0 ? args[idx + 1] : undefined;
};

const username = (readArg("username") || process.env.ADMIN_USERNAME || "NaomySalazar").trim();
const email = (readArg("email") || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = readArg("password") || process.env.ADMIN_PASSWORD || "";
const dataDir = resolve(readArg("data-dir") || process.env.DATA_DIR || join(ROOT, "data"));

if (!/^[a-zA-Z0-9_]{4,20}$/.test(username)) {
  console.error("Error: --username debe tener de 4 a 20 letras, números o guion bajo.");
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Error: indica un --email válido (o variable ADMIN_EMAIL).");
  process.exit(1);
}
if (typeof password !== "string" || password.length < 10 || password.length > 128) {
  console.error("Error: la contraseña (--password o ADMIN_PASSWORD) debe tener entre 10 y 128 caracteres.");
  process.exit(1);
}

const passwordHash = value => {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(value, salt, 64).toString("hex");
};

await mkdir(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, "portal.sqlite"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
db.exec(`CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL,
  email TEXT UNIQUE COLLATE NOCASE NOT NULL, password TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL DEFAULT 'player',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS content(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
initExtendedSchema(db);

const existing = db.prepare("SELECT id, username FROM users WHERE role='admin' OR email=? OR username=? ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END LIMIT 1").get(email, username);
const hashed = passwordHash(password);
if (existing) {
  db.prepare("UPDATE users SET username=?, email=?, password=?, verified=1, role='admin' WHERE id=?").run(username, email, hashed, existing.id);
  console.log(`Administrador actualizado: usuario=${username}, correo=${email}`);
} else {
  db.prepare("INSERT INTO users(username,email,password,verified,role,created_at,vote_ref) VALUES(?,?,?,1,'admin',?,?)")
    .run(username, email, hashed, Date.now(), generateVoteRef());
  console.log(`Administrador creado: usuario=${username}, correo=${email}`);
}
db.close();
