// ============================================================
// build.mjs — собирает однофайловую версию dist/game.html.
// ES-модули склеиваются в один inline-скрипт (import/export
// убираются), CSS и vendor-библиотеки инлайнятся. Файл
// открывается двойным кликом, без сервера. Запуск: node build.mjs
//
// Порядок модулей строится АВТОМАТИЧЕСКИ по графу импортов
// (топологическая сортировка, DFS от main.js): новые файлы в
// src/ (включая src/content/*) подхватываются без правки списка.
// ============================================================

import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

// ---------- 1. Все модули src/ (рекурсивно, включая подпапки) ----------
function listModules(dir, prefix = "") {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      out.push(...listModules(join(dir, ent.name), prefix + ent.name + "/"));
    } else if (ent.name.endsWith(".js")) {
      out.push(prefix + ent.name.slice(0, -3));
    }
  }
  return out;
}
const modules = listModules(join(root, "src")).sort();
const readFileOf = (name) =>
  readFileSync(join(root, "src", `${name}.js`), "utf8");

// Разрешение относительного спецификатора: "./x.js" | "../y.js".
// Возвращает имя модуля в src/ либо путь vendor-файла.
function resolveSpec(module, spec) {
  const base = posix.dirname(posix.join("src", module));
  const target = posix.normalize(posix.join(base, spec));
  if (target.startsWith("src/") && target.endsWith(".js")) {
    return { mod: target.slice(4, -3) };
  }
  return { vendor: target };
}

const vendorImports = new Map(); // "vendor/..." -> { ns: Set, named: Set }

function recordVendorImport(spec, clause) {
  const key = spec;
  if (!vendorImports.has(key)) {
    vendorImports.set(key, { ns: new Set(), named: new Set() });
  }
  const entry = vendorImports.get(key);
  const c = clause.trim();
  const nsMatch = c.match(/^\*\s+as\s+([A-Za-z_$][\w$]*)$/);
  if (nsMatch) {
    entry.ns.add(nsMatch[1]);
    return;
  }
  const namedMatch = c.match(/^\{([\s\S]*)\}$/);
  if (namedMatch) {
    for (const part of namedMatch[1].split(",")) {
      const name = part.trim();
      if (name) entry.named.add(name);
    }
  }
}

// ---------- 2. Граф импортов ----------
const deps = new Map();
const addDep = (module, spec) => {
  const r = resolveSpec(module, spec);
  if (r.mod) {
    if (!modules.includes(r.mod))
      throw new Error(
        `src/${module}.js импортирует "${spec}", а файла src/${r.mod}.js нет`,
      );
    if (!deps.has(module)) deps.set(module, []);
    if (!deps.get(module).includes(r.mod)) deps.get(module).push(r.mod);
  }
  return r;
};

const IMPORT_SCAN_RE =
  /^import\s+(?:[^;'"]*?\s+from\s*)?(['"])(\.[^'"]+)\1\s*;|^export\s*(?:\*\s*from|\{[^}]*\}\s*from)\s+(['"])(\.[^'"]+)\3\s*;/gm;

for (const name of modules) {
  const src = readFileOf(name);
  let m;
  const seen = new Set();
  IMPORT_SCAN_RE.lastIndex = 0;
  while ((m = IMPORT_SCAN_RE.exec(src))) {
    const spec = m[2] || m[4];
    if (seen.has(spec)) continue;
    seen.add(spec);
    addDep(name, spec);
  }
}

// ---------- 3. Топологический порядок (DFS от точки входа) ----------
const ENTRY = "main";
if (!modules.includes(ENTRY)) throw new Error("src/main.js не найден");
const order = [];
const mark = new Map();
const stack = [];
function visit(name) {
  const st = mark.get(name);
  if (st === 2) return;
  if (st === 1) {
    throw new Error(`Циклический импорт: ${stack.concat(name).join(" → ")}`);
  }
  mark.set(name, 1);
  stack.push(name);
  for (const d of deps.get(name) ?? []) visit(d);
  stack.pop();
  mark.set(name, 2);
  order.push(name);
}
visit(ENTRY);
const leftovers = modules.filter((m) => !order.includes(m));
for (const m of leftovers) visit(m); // недостижимые от main — в конец
if (leftovers.length) {
  console.warn(
    `⚠ Модули, не достижимые из main.js (добавлены в конец): ${leftovers.join(", ")}`,
  );
}

// ---------- 4. Склейка: убираем import/export ----------
let jsBody = "";
for (const name of order) {
  let src = readFileOf(name);

  const record = (spec, clause) => {
    const r = resolveSpec(name, spec);
    if (r.vendor) recordVendorImport(r.vendor, clause ?? "");
  };

  src = src.replace(
    /^import\s+([^;]*?)\s*from\s+(['"])([^'"]+)\2\s*;\s*$/gm,
    (_, clause, __, spec) => {
      if (spec.startsWith(".")) record(spec, clause);
      return "";
    },
  );

  src = src.replace(/^import\s+(['"])(\.[^'"]+)\1\s*;\s*$/gm, (_, __, spec) => {
    record(spec, "");
    return "";
  });

  src = src.replace(
    /^export\s*(?:\{[^}]*\}|\*)\s*from\s+(['"])([^'"]+)\1\s*;\s*$/gm,
    "",
  );

  src = src.replace(
    /^export\s+(?=(?:async\s+function|function|class|const|let|var)\b)/gm,
    "",
  );
  src = src.replace(/^export\s*\{[^}]*\}\s*;\s*$/gm, "");

  jsBody += `\n// ===== src/${name}.js =====\n` + src;
}

// ---------- 5. Vendor-модули: importmap из data:-URL ----------
// Рекурсивно подтягиваем транзитивные относительные импорты внутри vendor/
// (например, three.module.min.js -> ./three.core.min.js)
const VENDOR_FROM_RE =
  /(^|[;\n}]|\*\/)(\s*(?:import|export)\s*(?:\*\s*(?:as\s+[A-Za-z_$][\w$]*\s+)?|\{[^}]*\}\s*|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^}]*\}\s*|\*\s*as\s+[A-Za-z_$][\w$]*\s+)|\s+))from\s*)(['"])(\.\.?\/[^'"]+)\3/gm;
const VENDOR_SIDE_RE = /(^|[;\n}]|\*\/)(\s*import\s*)(['"])(\.\.?\/[^'"]+)\3/gm;

const importMap = { imports: {} };
const queue = [...vendorImports.keys()];
const visited = new Set();

while (queue.length) {
  const key = queue.shift();
  if (visited.has(key)) continue;
  visited.add(key);

  const baseDir = posix.dirname(key);
  let vendorSrc = readFileSync(join(root, ...key.split("/")), "utf8");

  const resolveRel = (rel) => {
    const target = posix.normalize(posix.join(baseDir, rel));
    if (!visited.has(target)) queue.push(target);
    return target;
  };

  vendorSrc = vendorSrc.replace(
    VENDOR_FROM_RE,
    (_, p1, p2, q, rel) => `${p1}${p2}${q}${resolveRel(rel)}${q}`,
  );
  vendorSrc = vendorSrc.replace(
    VENDOR_SIDE_RE,
    (_, p1, p2, q, rel) => `${p1}${p2}${q}${resolveRel(rel)}${q}`,
  );

  importMap.imports[key] =
    "data:text/javascript;charset=utf-8;base64," +
    Buffer.from(vendorSrc, "utf8").toString("base64");
}

const importLines = [];
for (const [key, { ns, named }] of vendorImports.entries()) {
  for (const alias of ns) {
    importLines.push(`import * as ${alias} from "${key}";`);
  }
  if (named.size) {
    importLines.push(`import { ${[...named].join(", ")} } from "${key}";`);
  }
}

const js = (importLines.length ? importLines.join("\n") + "\n" : "") + jsBody;

// ---------- 6. Сборка dist/game.html ----------
const css = readFileSync(join(root, "css", "style.css"), "utf8");
let html = readFileSync(join(root, "index.html"), "utf8");

html = html.replace(
  '<link rel="stylesheet" href="css/style.css">',
  () => "<style>\n" + css + "\n</style>",
);

// Инлайним изображения из img/ (logo.png и т.д.) в data-URL
const IMG_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
};
html = html.replace(
  /((?:src|href)=["'])(img\/[^"']+)(["'])/g,
  (full, pre, relPath, post) => {
    const filePath = join(root, ...relPath.split("/"));
    if (!existsSync(filePath)) {
      console.warn(`⚠ Изображение не найдено для инлайна: ${relPath}`);
      return full;
    }
    const ext = relPath.split(".").pop()?.toLowerCase();
    const mime = IMG_MIME[ext] || "application/octet-stream";
    const b64 = readFileSync(filePath).toString("base64");
    return `${pre}data:${mime};base64,${b64}${post}`;
  },
);

// Инлайним UMD/глобальные vendor-скрипты (ogl, tsparticles)
html = html.replace(
  /<script\s+src="(vendor\/[^"]+)"><\/script>/g,
  (_, relPath) => {
    const safeVendor = readFileSync(
      join(root, ...relPath.split("/")),
      "utf8",
    ).replace(/<\/script/gi, "<\\/script");
    return "<script>\n" + safeVendor + "\n</script>";
  },
);

const safeJs = js.replace(/<\/script/gi, "<\\/script");
const importMapTag = `<script type="importmap">\n${JSON.stringify(importMap)}\n</script>\n`;

html = html.replace(
  '<script type="module" src="src/main.js"></script>',
  () => importMapTag + '<script type="module">\n' + safeJs + "\n</script>",
);

mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(join(root, "dist", "game.html"), html);
console.log(
  `✔ dist/game.html собран (${(html.length / 1024).toFixed(1)} КБ, модулей: ${order.length}, vendor-модулей: ${visited.size}) — открывается двойным кликом, без сервера.`,
);
