// ============================================================
// vendor-sync.mjs — скачивание и проверка SHA-256 библиотек из
// vendor/manifest.json.
//
// Режимы:
//   node vendor-sync.mjs           — проверить локальные файлы и скачать недостающие
//   node vendor-sync.mjs --update  — перекачать все и обновить версии/SHA-256 в manifest.json
//   node vendor-sync.mjs --verify  — оффлайн-проверка SHA-256 без скачивания
//
// Добавить новую библиотеку: допишите одну запись с "sha256": null в vendor/manifest.json (не тут!)
// и запустите батник — скачается только она, остальные не тронет.
// ============================================================

import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  unlinkSync,
  renameSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const vendorDir = join(root, "vendor");
const manifestPath = join(vendorDir, "manifest.json");

const args = new Set(process.argv.slice(2));
const forceUpdate = args.has("--update");
const verifyOnly = args.has("--verify");

if (!existsSync(vendorDir)) mkdirSync(vendorDir, { recursive: true });
if (!existsSync(manifestPath)) {
  console.error("✘ Не найден vendor/manifest.json");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const sha256Of = (buf) => createHash("sha256").update(buf).digest("hex");

function downloadWithCurl(url, fileName) {
  const tmpPath = join(vendorDir, `.tmp-${fileName}`);
  const hdrPath = join(vendorDir, `.hdr-${fileName}`);
  try {
    execFileSync(
      "curl",
      ["-L", "-f", "-sS", "-D", hdrPath, url, "-o", tmpPath],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const buf = readFileSync(tmpPath);
    const headers = existsSync(hdrPath) ? readFileSync(hdrPath, "utf8") : "";
    const matches = [...headers.matchAll(/^x-jsd-version:\s*(.+)$/gim)];
    const resolvedVersion = matches.length
      ? matches[matches.length - 1][1].trim()
      : null;
    return { buf, sha256: sha256Of(buf), tmpPath, hdrPath, resolvedVersion };
  } catch (err) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {}
    try {
      if (existsSync(hdrPath)) unlinkSync(hdrPath);
    } catch {}
    throw err;
  }
}

let changedManifest = false;
let failed = 0;

for (const [fileName, entry] of Object.entries(manifest)) {
  const targetPath = join(vendorDir, fileName);
  const hasFile = existsSync(targetPath);

  if (verifyOnly) {
    if (!hasFile) {
      console.error(`✘ [missing] ${fileName}`);
      failed++;
      continue;
    }
    const localHash = sha256Of(readFileSync(targetPath));
    if (entry.sha256 && localHash !== entry.sha256) {
      console.error(
        `✘ [mismatch] ${fileName}: хэш не совпадает с manifest.json`,
      );
      failed++;
    } else {
      console.log(`✔ [ok] ${fileName} (${entry.version || "?"})`);
    }
    continue;
  }

  // Если файл на месте и его хэш совпадает с зафиксированным — не перекачиваем
  if (!forceUpdate && hasFile && entry.sha256) {
    const localHash = sha256Of(readFileSync(targetPath));
    if (localHash === entry.sha256) {
      console.log(`✔ [cached] ${fileName} (${entry.version || "?"})`);
      continue;
    }
    console.warn(`⚠ Локальный ${fileName} изменён/повреждён, перекачиваем...`);
  }

  let dl;
  try {
    dl = downloadWithCurl(entry.url, fileName);
  } catch (err) {
    console.error(`✘ [error] Не удалось скачать ${fileName}: ${err.message}`);
    failed++;
    continue;
  }

  try {
    // Защита: если хэш уже был зафиксирован и не передан --update, не даём молча подменить файл
    if (!forceUpdate && entry.sha256 && dl.sha256 !== entry.sha256) {
      console.error(
        `✘ [changed] ${fileName}: файл на CDN изменился!\n` +
          `   ожидался SHA-256: ${entry.sha256}\n` +
          `   получен  SHA-256: ${dl.sha256}` +
          (dl.resolvedVersion ? ` (версия: ${dl.resolvedVersion})` : "") +
          `\n   Если обновление намеренное, запустите: node vendor-sync.mjs --update`,
      );
      failed++;
      continue;
    }

    renameSync(dl.tmpPath, targetPath);
    dl.tmpPath = null;

    const prevHash = entry.sha256;
    const nextVersion = dl.resolvedVersion || entry.version || "unknown";
    if (
      entry.sha256 !== dl.sha256 ||
      entry.version !== nextVersion ||
      entry.bytes !== dl.buf.length
    ) {
      entry.version = nextVersion;
      entry.sha256 = dl.sha256;
      entry.bytes = dl.buf.length;
      entry.updatedAt = new Date().toISOString().slice(0, 10);
      changedManifest = true;
    }

    console.log(
      `✔ [${prevHash ? "updated" : "added"}] ${fileName} (${entry.version}, ${(dl.buf.length / 1024).toFixed(1)} КБ)`,
    );
  } finally {
    try {
      if (dl.tmpPath && existsSync(dl.tmpPath)) unlinkSync(dl.tmpPath);
    } catch {}
    try {
      if (dl.hdrPath && existsSync(dl.hdrPath)) unlinkSync(dl.hdrPath);
    } catch {}
  }
}

if (changedManifest) {
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log("✔ vendor/manifest.json обновлён.");
}

if (failed > 0) {
  console.error(`\nЗавершено с ошибками: ${failed}`);
  process.exit(1);
}
