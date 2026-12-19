// ============================================================
// build.mjs — собирает однофайловую версию dist/game.html.
// ES-модули склеиваются в один inline-скрипт (import/export
// убираются), CSS инлайнится. Файл открывается двойным кликом,
// без сервера. Запуск: node build.mjs
// ============================================================

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));

// Порядок = топологический порядок зависимостей
const order = ['rng', 'hex', 'data', 'mapgen', 'state', 'dice', 'combat', 'events', 'game', 'render', 'ui', 'main'];

let js = '';
for (const name of order) {
  let src = readFileSync(join(root, 'src', name + '.js'), 'utf8');
  src = src.replace(/^import\s.+?;\s*$/gm, '');                       // однострочные импорты
  src = src.replace(/^export\s+(?=(?:function|class|const|let|var)\b)/gm, ''); // export-ключевые слова
  js += `\n// ===== src/${name}.js =====\n` + src;
}

const css = readFileSync(join(root, 'css', 'style.css'), 'utf8');
let html = readFileSync(join(root, 'index.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => '<style>\n' + css + '\n</style>');
html = html.replace('<script type="module" src="src/main.js"></script>', () => '<script type="module">\n' + js + '\n</script>');

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'game.html'), html);
console.log(`✔ dist/game.html собран (${(html.length / 1024).toFixed(1)} КБ) — открывается двойным кликом, без сервера.`);
