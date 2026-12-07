import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function detectMagic(buf) {
  if (!buf || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export function decodeAndValidateImage(input, maxBytes = MAX_IMAGE_BYTES) {
  if (typeof input !== "string" || !input.trim()) {
    throw Object.assign(Error("INVALID_IMAGE"), { status: 400 });
  }
  const match = input.trim().match(/^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  const rawBase64 = match ? match[1].replace(/\s+/g, "") : input.trim().replace(/\s+/g, "");
  if (!rawBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64)) {
    throw Object.assign(Error("INVALID_IMAGE"), { status: 400 });
  }
  const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
  if (estimatedBytes > maxBytes) {
    throw Object.assign(Error("IMAGE_TOO_LARGE"), { status: 413 });
  }
  const buffer = Buffer.from(rawBase64, "base64");
  if (buffer.length > maxBytes) {
    throw Object.assign(Error("IMAGE_TOO_LARGE"), { status: 413 });
  }
  const detected = detectMagic(buffer);
  if (!detected) {
    throw Object.assign(Error("INVALID_IMAGE"), { status: 400 });
  }
  return { buffer, ext: detected.ext, mime: detected.mime };
}

export async function saveImageToDir(dir, dataUrl, prefix = "") {
  const img = decodeAndValidateImage(dataUrl);
  await mkdir(dir, { recursive: true });
  const filename = `${prefix}${randomUUID()}.${img.ext}`;
  const fullPath = join(dir, filename);
  await writeFile(fullPath, img.buffer);
  return { filename, fullPath, ...img };
}

export async function saveQrImage(dataDir, dataUrl) {
  const img = decodeAndValidateImage(dataUrl);
  await mkdir(dataDir, { recursive: true });
  for (const ext of ["png", "jpg", "webp"]) {
    await unlink(join(dataDir, `qr.${ext}`)).catch(() => {});
  }
  const filename = `qr.${img.ext}`;
  await writeFile(join(dataDir, filename), img.buffer);
  return { filename, ...img };
}

export async function readQrImage(dataDir) {
  const mimeMap = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
  for (const ext of ["png", "jpg", "webp"]) {
    const bytes = await readFile(join(dataDir, `qr.${ext}`)).catch(() => null);
    if (bytes) return { bytes, mime: mimeMap[ext], filename: `qr.${ext}` };
  }
  return null;
}

export async function hasQrImage(dataDir) {
  const files = await readdir(dataDir).catch(() => []);
  return files.some(f => /^qr\.(png|jpg|webp)$/.test(f));
}
