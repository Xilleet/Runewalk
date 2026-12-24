// ============================================================
// dom-smoke.mjs — прогон однофайловой сборки в Node с DOM-заглушками.
// Проверяет загрузку, все типы модалок и обработчики кликов.
// Запуск: node build.mjs && node dom-smoke.mjs
// ============================================================

import { readFileSync, writeFileSync, unlinkSync } from "node:fs";

if (typeof globalThis.AudioContext === "undefined") {
  globalThis.AudioContext = class {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {}
    createBuffer() {
      return { getChannelData: () => new Float32Array(0) };
    }
    createBufferSource() {
      return { connect() {}, start() {}, stop() {} };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }
  };
}

const html = readFileSync(new URL("./dist/game.html", import.meta.url), "utf8");
const rawJs = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const js = rawJs.replace(/((?:from|import)\s+["'])vendor\//g, "$1./vendor/");
const bundlePath = new URL("./.bundle-test.mjs", import.meta.url);
writeFileSync(bundlePath, js);

// ---------- DOM-заглушки ----------
const ctx = new Proxy(
  {},
  {
    get(t, p) {
      if (p === "createRadialGradient" || p === "createLinearGradient")
        return () => ({ addColorStop() {} });
      return p in t ? t[p] : () => {};
    },
    set(t, p, v) {
      t[p] = v;
      return true;
    },
  },
);

const elements = new Map();
function makeEl(id) {
  const children = new Map();
  const el = {
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    disabled: false,
    title: "",
    scrollTop: 0,
    scrollHeight: 0,
    offsetWidth: 100,
    dataset: {},
    width: 0,
    height: 0,
    style: {
      setProperty(k, v) {
        this[k] = v;
      },
      removeProperty(k) {
        delete this[k];
      },
    },
    classList: {
      _s: new Set(["hidden"]),
      add(c) {
        this._s.add(c);
      },
      remove(c) {
        this._s.delete(c);
      },
      contains(c) {
        return this._s.has(c);
      },
      toggle(c, force) {
        const on = force === undefined ? !this._s.has(c) : !!force;
        if (on) this._s.add(c);
        else this._s.delete(c);
        return on;
      },
    },
    _attrs: {},
    getAttribute(k) {
      return this._attrs[k] ?? null;
    },
    setAttribute(k, v) {
      this._attrs[k] = String(v);
    },
    addEventListener() {},
    setPointerCapture() {},
    appendChild() {},
    remove() {},
    focus() {},
    getBoundingClientRect: () => ({ width: 800, height: 600, left: 0, top: 0 }),
    querySelector(sel) {
      if (!children.has(sel)) children.set(sel, makeEl(`${id}:${sel}`));
      return children.get(sel);
    },
    querySelectorAll: () => [],
    getContext: () => ctx,
    parentElement: null,
  };
  return el;
}
function getEl(id) {
  if (!elements.has(id)) elements.set(id, makeEl(id));
  return elements.get(id);
}
getEl("map-canvas").parentElement = getEl("map-wrap");

const handlers = {};
globalThis.document = {
  getElementById: getEl,
  querySelector: () => null,
  createElement: (tag) => makeEl(tag),
  documentElement: makeEl("html"),
  body: makeEl("body"),
  addEventListener: (type, fn) => {
    handlers[type] = fn;
  },
};
globalThis.window = {
  devicePixelRatio: 1,
  innerWidth: 1280,
  innerHeight: 800,
  addEventListener() {},
};
globalThis.SVGElement = class {};
globalThis.NodeList = class {};
globalThis.HTMLCollection = class {};
globalThis.location = { search: "?seed=dom-test" };
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
let rafCalled = false;
globalThis.requestAnimationFrame = (fn) => {
  if (!rafCalled) {
    rafCalled = true;
    fn(1000);
  }
  return 0;
};
globalThis.cancelAnimationFrame = () => {};
globalThis.ResizeObserver = class {
  observe() {}
};

// ---------- запуск ----------
let passed = 0,
  failed = 0;
const check = (name, cond) => {
  if (cond) passed++;
  else {
    failed++;
    console.error("✘ ПРОВАЛ:", name);
  }
};

try {
  await import(bundlePath.href);
  const game = globalThis.window.game;
  check("игра загрузилась", !!game && game.state.phase === "explore");
  check("сид из URL", game.state.seed === "dom-test");
  check("карта отрисована (rAF)", rafCalled);

  const click = (action, extra = {}) =>
    handlers.click({
      target: {
        closest: (sel) =>
          sel === "[data-action]"
            ? { dataset: { action, ...extra }, disabled: false }
            : null,
      },
    });
  const modalHtml = () => getEl("modal-box").innerHTML;
  const modalVisible = () => !getEl("modal-root").classList.contains("hidden");
  const battleHtml = () => getEl("battle-root").innerHTML;
  const battleVisible = () =>
    !getEl("battle-root").classList.contains("hidden");

  // справка
  click("help");
  check(
    "справка открылась по кнопке",
    modalVisible() && modalHtml().includes("Правила"),
  );
  click("close-local");
  check("справка закрылась", !modalVisible());

  // конец хода кликом и клавишей
  click("end-turn");
  check("конец хода кликом", game.state.turn === 2);
  handlers.keydown({
    code: "Space",
    preventDefault() {},
    target: { tagName: "BODY" },
  });
  check("конец хода пробелом", game.state.turn === 3);

  // ---------- бой через UI ----------
  game.beginCombat(["goblin", "wolf"]);
  check(
    "сцена боя открылась",
    battleVisible() && battleHtml().includes("Поле боя"),
  );
  let guard = 0;
  while (game.state.phase === "combat" && guard++ < 500) {
    game.clearTimers();
    const act =
      game.state.combat && game.state.combat.order[game.state.combat.idx];
    if (!act) break;
    if (act.kind === "hero") {
      if (act.ref.stunned || act.ref.frozen) {
        game.heroSkipStep();
      } else {
        const target = game.state.combat.enemies.find((e) => e.hp > 0);
        click("combat-target", { uid: target.uid });
        if (act.ref.hp < act.ref.maxHp * 0.4 && game.state.bag.potion > 0)
          click("combat-potion");
        else click("combat-attack");
      }
    } else if (act.kind === "ally") {
      game.allyStep();
    } else {
      game.enemyStep();
    }
    if (game.state.combat?.busy) {
      game.clearTimers();
      game.state.combat.busy = false;
      game.postAction();
    }
  }
  game.clearTimers();
  check(
    "бой через UI завершился",
    ["explore", "over", "won"].includes(game.state.phase),
  );
  if (modalHtml().includes("Трофеи")) click("close-local");
  if (game.state.phase === "over") {
    game.restart("dom-recover");
  }

  // ---------- кубиковое событие ----------
  game.state.pendingEvent = {
    kind: "dice",
    heroId: null,
    result: null,
    passed: false,
    def: {
      id: "t",
      title: "Тестовое испытание",
      stat: "agi",
      dice: 5,
      need: 3,
      text: "Проверка интерфейса.",
      success: { gold: 5 },
      successText: "Успех.",
      fail: { hpEach: 2 },
      failText: "Провал.",
    },
  };
  game.state.phase = "event";
  game.refresh();
  check("модалка события", modalHtml().includes("Тестовое испытание"));
  click("event-hero", { hero: "h1" });
  click("event-roll");
  check("кубы брошены", !!game.state.pendingEvent.result);
  click("skip-dice");
  check("итог броска показан", modalHtml().includes("Успехов:"));
  click("event-continue");
  check("событие закрыто", game.state.phase === "explore");

  // ---------- святилище ----------
  const shrineCell = [...game.state.map.cells.values()].find(
    (c) => c.poi === "shrine",
  );
  game.state.pendingEvent = {
    kind: "shrine",
    cellKey: `${shrineCell.q},${shrineCell.r}`,
  };
  game.state.phase = "event";
  game.refresh();
  check("модалка святилища", modalHtml().includes("Святилище"));
  const strBefore = game.state.party[1].stats.str;
  click("shrine-hero", { hero: "h1" });
  click("shrine-stat", { stat: "str" });
  check(
    "благословение применено",
    game.state.party[1].stats.str === strBefore + 1 &&
      game.state.phase === "explore",
  );

  // ---------- город ----------
  const town = [...game.state.map.cells.values()].find((c) => c.poi === "town");
  game.handleArrival(town);
  game.refresh();
  check("модалка города", modalHtml().includes("Лавка"));
  game.state.gold = 300;
  const potBefore = game.state.bag.potion;
  click("buy-consumable", { item: "potion" });
  check("покупка зелья через UI", game.state.bag.potion === potBefore + 1);
  const shopBefore = town.shop.length;
  for (const h of game.state.party) {
    if (town.shop.length < shopBefore) break;
    click("buy-equip", { idx: "0" });
    if (h === game.state.party[0]) {
      check("выбор героя для экипировки", modalHtml().includes("Кому надеть"));
    }
    click("equip-hero", { hero: h.id });
  }
  check("экипировка куплена", town.shop.length === shopBefore - 1);
  game.state.party[0].hp = 5;
  click("rest");
  check("отдых через UI", game.state.party[0].hp === game.state.party[0].maxHp);
  click("leave-town");
  check("выход из города", game.state.phase === "explore");

  // ---------- сумка ----------
  game.state.party[2].hp = 5;
  click("bag-item", { item: "potion" });
  check("модалка зелья", modalHtml().includes("Кого вылечить"));
  click("potion-hero", { hero: "h2" });
  check("зелье выпито вне боя", game.state.party[2].hp > 5);

  // ---------- сохранение / новая игра ----------
  click("save");
  check("сохранение записано", store.has("royal-quest-save-v1"));
  click("load");
  check(
    "загрузка работает",
    game.state.seed === "dom-test" || game.state.seed === "dom-recover",
  );
  click("new-game");
  check("модалка новой игры", modalHtml().includes("Новый поход"));
  getEl("seed-input").value = "fresh-seed";
  click("restart-seed");
  check(
    "рестарт с новым сидом",
    game.state.seed === "fresh-seed" && game.state.turn === 1,
  );
  if (game.state.pendingEvent?.kind === "traits_reveal") {
    click("traits-roll");
    click("skip-dice");
    click("traits-continue");
  }
  check(
    "после старта открыт стартовый город",
    game.state.phase === "town" && modalHtml().includes("Покинуть город"),
  );
} finally {
  unlinkSync(bundlePath);
}

console.log(`\nDOM-смоук: ${passed} пройдено, ${failed} провалено.`);
process.exit(failed ? 1 : 0);
