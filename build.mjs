// ============================================================
// build.mjs — собирает однофайловую версию dist/game.html.
// ES-модули склеиваются в один inline-скрипт (import/export
// убираются), CSS и vendor-библиотеки инлайнятся. Файл
// открывается двойным кликом, без сервера. Запуск: node build.mjs
// ============================================================

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

// Порядок = топологический порядок зависимостей (все модули из src/)
const order = [
  "version",
  "rng",
  "hex",
  "data",
  "sockets",
  "loot",
  "mapgen",
  "sfx",
  "music",
  "anim",
  "dice3d",
  "shaderOverlay",
  "particles",
  "state",
  "dice",
  "battlefield",
  "forge",
  "combat",
  "events",
  "game",
  "render",
  "ui",
  "main",
];

const actualFiles = readdirSync(join(root, "src"))
  .filter((f) => f.endsWith(".js"))
  .map((f) => f.slice(0, -3));
const missing = actualFiles.filter((f) => !order.includes(f));
if (missing.length) {
  throw new Error(
    `В build.mjs не включены модули из src/: ${missing.join(", ")}`,
  );
}

const vendorImports = new Map(); // "vendor/..." -> { ns: Set, named: Set }

function recordVendorImport(spec, clause) {
  const key = posix.normalize(posix.join("src", spec)); // "../vendor/x.js" -> "vendor/x.js"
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

let jsBody = "";
for (const name of order) {
  let src = readFileSync(join(root, "src", name + ".js"), "utf8");

  src = src.replace(
    /^import\s+([^;]*?)\s*from\s*(['"])([^'"]+)\2\s*;\s*$/gm,
    (_, clause, __, spec) => {
      if (spec.startsWith("../vendor/")) recordVendorImport(spec, clause);
      return "";
    },
  );
  src = src.replace(/^import\s+(['"])\.\/[^'"]+\1\s*;\s*$/gm, "");
  src = src.replace(
    /^export\s+(?=(?:async\s+function|function|class|const|let|var)\b)/gm,
    "",
  );
  src = src.replace(/^export\s*\{[^}]*\}\s*;\s*$/gm, "");

  jsBody += `\n// ===== src/${name}.js =====\n` + src;
}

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

const css = readFileSync(join(root, "css", "style.css"), "utf8");
let html = readFileSync(join(root, "index.html"), "utf8");

html = html.replace(
  '<link rel="stylesheet" href="css/style.css">',
  () => "<style>\n" + css + "\n</style>",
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
  `✔ dist/game.html собран (${(html.length / 1024).toFixed(1)} КБ, vendor-модулей: ${visited.size}) — открывается двойным кликом, без сервера.`,
);
