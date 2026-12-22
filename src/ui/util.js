// util.js — генератор сидов и экранирование HTML

export function randomSeed() {
  const a = [
    "багровый",
    "туманный",
    "древний",
    "ледяной",
    "громовой",
    "сумрачный",
    "золотой",
  ];
  const b = ["ворон", "дуб", "клинок", "прилив", "сокол", "терн", "молот"];
  return `${a[Math.floor(Math.random() * a.length)]}-${b[Math.floor(Math.random() * b.length)]}-${Math.floor(Math.random() * 900 + 100)}`;
}

export function esc(str) {
  return String(str).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
