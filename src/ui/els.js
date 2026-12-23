// els.js — кэш DOM-ссылок и хелпер $

export function createEls() {
  const $ = (id) => document.getElementById(id);
  const els = {
    turn: $("turn-num"),
    boss: $("boss-stat"),
    ap: $("ap-pips"),
    gold: $("gold-num"),
    threat: $("threat-num"),
    seed: $("seed-label"),
    zone: $("zone-stat"),
    party: $("party-cards"),
    bag: $("bag-row"),
    contracts: $("contracts-panel"),
    log: $("log-list"),
    modalRoot: $("modal-root"),
    modalLogo: $("modal-logo"),
    modalBox: $("modal-box"),
    shopTip: $("shop-tip"),
    toast: $("toast"),
    tip: $("tile-tip"),
    poiBtn: $("poi-enter-btn"),
    mapWrap: $("map-wrap"),
    legend: $("map-legend"),
    endTurn: $("btn-end-turn"),
    time: $("time-stat"),
    weather: $("weather-stat"),
    battleRoot: $("battle-root"),
    musicBtn: $("btn-music"),
    bagPanel: $("bag-panel"),
    bagToggle: $("btn-bag-toggle"),
  };
  return { $, els };
}
