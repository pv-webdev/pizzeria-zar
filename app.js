"use strict";
// shortcut: empty number opens WhatsApp's contact picker; set the pizzeria's number (e.g. "48713000000") for a real client
const WHATSAPP_NUMBER = "";
const DELIVERY_FEE = 9, FREE_FROM = 80, MIN_DELIVERY = 45;

const img = (id, small) => `img/${id}${small ? "-120" : ""}.webp`;
const MENU = [
  { id: "margherita", name: "Margherita", price: 34, tags: ["klasyczne", "wege"] },
  { id: "bufala", name: "Bufala", price: 42, tags: ["klasyczne", "wege"] },
  { id: "diavola", name: "Diavola", price: 39, tags: ["klasyczne", "ostre"] },
  { id: "salame-olive", name: "Salame e olive", price: 40, tags: ["ostre"] },
  { id: "parma", name: "Parma e rucola", price: 46, tags: [] },
  { id: "spinaci", name: "Spinaci", price: 38, tags: ["wege"] },
  { id: "formaggi", name: "Quattro formaggi", price: 43, tags: ["wege"] },
  { id: "funghi", name: "Funghi e cipolla", price: 37, tags: ["wege"] },
];
const byId = Object.fromEntries(MENU.map(p => [p.id, p]));

/* build your own pizza: a base plus up to MAX_TOPS toppings; it goes to the cart as "own:salame+olive" */
const BASE = 32, MAX_TOPS = 5;
const TOPS = {
  salame: { price: 6, c: "#b3222c" }, prosciutto: { price: 8, c: "#e08a8f" }, cipolla: { price: 3, c: "#b05a8a" }, funghi: { price: 4, c: "#dcc6a6" },
  olive: { price: 4, c: "#2a2520" }, peperoncino: { price: 3, c: "#3d8b2a" }, pomodorini: { price: 4, c: "#e0301e" }, rucola: { price: 4, c: "#5a9a35" },
};
function item(id) {
  if (Object.hasOwn(byId, id)) return byId[id];
  const m = /^own:([a-z+]*)$/.exec(id);
  if (!m) return null;
  const tops = m[1] ? m[1].split("+") : [];
  if (tops.length > MAX_TOPS || !tops.every(k => Object.hasOwn(TOPS, k))) return null;
  if (id !== "own:" + Object.keys(TOPS).filter(k => tops.includes(k)).join("+")) return null; // no doubles, fixed order
  return { id, tops, price: BASE + tops.reduce((s, k) => s + TOPS[k].price, 0) };
}
const nameOf = (p, tr = t) => (p.tops ? `${tr("b.name")} (${p.tops.length ? p.tops.map(k => tr("top." + k)).join(", ") : tr("b.plain")})` : p.name);
const zl = n => `${n} zł`;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* language: saved choice, else browser language, else Polish */
const LANGS = Object.keys(I18N);
let lang = (() => {
  try { const s = localStorage.getItem("zar-lang"); if (LANGS.includes(s)) return s; } catch {}
  for (const l of navigator.languages || []) { const c = l.slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
  return "pl";
})();
const t = (key, vars = {}) => (I18N[lang][key] ?? I18N.pl[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
// order goes to Polish staff, so the WhatsApp message always uses Polish
const tPl = (key, vars = {}) => I18N.pl[key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);

/* cart state, kept between visits */
let cart = {};
try { cart = JSON.parse(localStorage.getItem("zar-cart")); } catch {}
if (!cart || typeof cart !== "object" || Array.isArray(cart)) cart = {};
for (const id in cart) { const q = Math.min(99, Math.floor(Number(cart[id]))); if (item(id) && q > 0) cart[id] = q; else delete cart[id]; }
const save = () => { try { localStorage.setItem("zar-cart", JSON.stringify(cart)); } catch {} };
const itemsCount = () => Object.values(cart).reduce((a, b) => a + b, 0);
const subtotal = () => Object.entries(cart).reduce((s, [id, q]) => s + item(id).price * q, 0);
const mode = () => $('input[name="mode"]:checked').value;
const fee = () => (mode() === "delivery" && subtotal() > 0 && subtotal() < FREE_FROM ? DELIVERY_FEE : 0);

function addToCart(id) {
  cart[id] = Math.min(99, (cart[id] || 0) + 1);
  save(); render();
  $$("[data-count]").forEach(c => { c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); });
}

/* menu */
const grid = $("#menu-grid");
const addLabel = done => `<i class="ph ph-${done ? "check" : "plus"}" aria-hidden="true"></i>${t(done ? "added" : "add")}`;
function renderMenu() {
  const filter = $('.chip[aria-pressed="true"]').dataset.filter;
  grid.innerHTML = MENU.map(p => `
    <article class="pizza" data-tilt="7" data-tags="${p.tags.join(" ")}"${filter === "all" || p.tags.includes(filter) ? "" : " hidden"}>
      <div class="ph-wrap"><img src="${img(p.id)}" alt="Pizza ${p.name}" loading="lazy" width="600" height="600"></div>
      <div class="pizza-body">
        <h3>${p.name}${p.tags.includes("ostre") ? ` <i class="ph ph-pepper tag-hot" role="img" aria-label="${t("hot.aria")}"></i>` : ""}</h3>
        <p>${t("desc." + p.id)}</p>
        <div class="pizza-foot">
          <span class="price">${zl(p.price)}</span>
          <button class="btn btn-primary add" type="button" data-add="${p.id}" aria-label="${t("add.aria", { name: p.name })}">${addLabel(false)}</button>
        </div>
      </div>
    </article>`).join("") + `<p class="empty-filter" hidden>${t("menu.none")}</p>`;
}
$$(".chip").forEach(chip => chip.addEventListener("click", () => {
  const f = chip.dataset.filter;
  $$(".chip").forEach(c => c.setAttribute("aria-pressed", String(c === chip)));
  let shown = 0;
  $$(".pizza", grid).forEach(card => {
    const ok = f === "all" || card.dataset.tags.split(" ").includes(f);
    card.hidden = !ok; shown += ok;
  });
  $(".empty-filter", grid).hidden = shown > 0;
}));
grid.addEventListener("click", e => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  addToCart(btn.dataset.add);
  btn.classList.add("done");
  btn.innerHTML = addLabel(true);
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.classList.remove("done"); btn.innerHTML = addLabel(false); }, 1200);
});

/* opening hours (hours.js) */
function statusText() {
  const s = Hours.status();
  if (s.open) return { open: true, text: t("status.open", { t: s.until }) };
  const when = s.inDays === 0 ? t("when.today") : s.inDays === 1 ? t("when.tomorrow") : t("day." + s.day);
  return { open: false, text: t("status.closedAt", { when, t: s.at }) };
}
const cap = s => s[0].toUpperCase() + s.slice(1);
function slotText(s, tr = t) {
  if (s.value === "asap") return tr("slot.asap");
  // staff may read the message a day later, so it names the weekday instead of "tomorrow"
  const when = s.inDays === 0 ? tr("when.today") : s.inDays === 1 && tr === t ? tr("when.tomorrow") : tr("day." + s.day);
  return cap(tr("slot.at", { when, t: s.time }));
}
function paintStatus() {
  const s = statusText(), el = $("[data-status]");
  el.textContent = s.text;
  el.classList.toggle("open", s.open);
}

/* cart drawer */
const dlg = $("dialog.cart"), form = $("form", dlg);
function render() {
  const n = itemsCount(), sub = subtotal(), total = sub + fee();
  $$("[data-count]").forEach(c => (c.textContent = n));
  $("[data-bar-total]").textContent = zl(total);
  $("[data-bar]").classList.toggle("show", n > 0);
  $("[data-lines]").innerHTML = Object.entries(cart).map(([id, q]) => {
    const p = item(id), name = nameOf(p);
    return `<div class="line">
      <img src="${img(p.tops ? "margherita" : p.id, true)}" alt="" width="56" height="56">
      <div><strong>${name}</strong><small>${t("line.each", { p: zl(p.price) })}</small></div>
      <div class="qty">
        <button class="icon-btn" type="button" data-dec="${id}" aria-label="${t("line.dec", { name })}"><i class="ph ph-minus" aria-hidden="true"></i></button>
        <output aria-label="${t("line.qty", { name })}">${q}</output>
        <button class="icon-btn" type="button" data-inc="${id}" aria-label="${t("line.inc", { name })}"><i class="ph ph-plus" aria-hidden="true"></i></button>
      </div>
    </div>`;
  }).join("");
  const sent = !$("[data-sent]").hidden;
  $("[data-empty]").hidden = n > 0 || sent;
  $("[data-lines]").hidden = sent;
  $("[data-details]").hidden = $("[data-foot]").hidden = n === 0 || sent;
  $("[data-address]").hidden = mode() !== "delivery";
  $("[data-subtotal]").textContent = zl(sub);
  $("[data-fee]").textContent = mode() === "delivery" ? (fee() ? zl(fee()) : t("sum.free")) : t("sum.pickup");
  $("[data-total]").textContent = zl(total);
}
function fillSlots() {
  const sel = $("#f-time"), prev = sel.value, list = Hours.slots();
  sel.innerHTML = list.map(s => `<option value="${s.value}">${slotText(s)}</option>`).join("");
  if (list.some(s => s.value === prev)) sel.value = prev;
}
$$("[data-open-cart]").forEach(b => b.addEventListener("click", () => {
  $("[data-sent]").hidden = true;
  fillSlots(); render(); hideError();
  dlg.showModal();
}));
dlg.addEventListener("click", e => {
  if (e.target === dlg) return dlg.close();
  if (e.target.closest("[data-close]")) {
    dlg.close();
    if (e.target.closest("[data-goto-menu]")) $("#menu").scrollIntoView();
    return;
  }
  const inc = e.target.closest("[data-inc]"), dec = e.target.closest("[data-dec]");
  if (inc) cart[inc.dataset.inc] = Math.min(99, cart[inc.dataset.inc] + 1);
  if (dec && --cart[dec.dataset.dec] <= 0) delete cart[dec.dataset.dec];
  if (inc || dec) {
    const which = inc ? "inc" : "dec", id = (inc || dec).dataset[which];
    save(); render();
    ($(`[data-${which}="${id}"]`, dlg) || $(`[data-inc="${id}"]`, dlg) || $("[data-close]", dlg)).focus();
  }
});
form.addEventListener("change", e => { if (e.target.name === "mode") { render(); hideError(); } });

const errEl = $("[data-error]");
function hideError() { errEl.hidden = true; $$("[aria-invalid]", form).forEach(el => el.removeAttribute("aria-invalid")); }
function fail(msg, field) {
  errEl.textContent = msg; errEl.hidden = false;
  if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
  return false;
}
function validate() {
  hideError();
  if (!itemsCount()) return fail(t("cart.empty"));
  const f = form.elements;
  if (mode() === "delivery") {
    if (!f.address.value.trim()) return fail(t("err.address"), f.address);
    if (subtotal() < MIN_DELIVERY) return fail(t("err.min", { n: MIN_DELIVERY }));
  }
  if (!f.name.value.trim()) return fail(t("err.name"), f.name);
  if (!/^\+?[\d\s()-]{9,20}$/.test(f.phone.value.trim()) || f.phone.value.replace(/\D/g, "").length < 9) return fail(t("err.phone"), f.phone);
  if (!Hours.slots().some(s => s.value === f.time.value)) { fillSlots(); return fail(t("err.slot"), f.time); }
  return true;
}
form.addEventListener("submit", e => {
  e.preventDefault();
  if (!validate()) return;
  const f = form.elements;
  const time = slotText(Hours.slots().find(s => s.value === f.time.value), tPl);
  const msg = [
    "Zamówienie ze strony Żar",
    ...Object.entries(cart).map(([id, q]) => `${q} × ${nameOf(item(id), tPl)} (${zl(item(id).price * q)})`),
    mode() === "delivery" ? `Dowóz: ${f.address.value.trim()} (${fee() ? zl(fee()) : "gratis"})` : "Odbiór osobisty",
    `Godzina: ${time}`,
    `Razem: ${zl(subtotal() + fee())}`,
    `Imię: ${f.name.value.trim()}`,
    `Telefon: ${f.phone.value.trim()}`,
    f.notes.value.trim() && `Uwagi: ${f.notes.value.trim()}`,
    lang !== "pl" && `Język klienta: ${lang === "uk" ? "UA" : lang.toUpperCase()}`,
  ].filter(Boolean).join("\n");
  const link = $("[data-wa]");
  link.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
  window.open(link.href, "_blank", "noopener");
  // the page can't see whether the message was sent, so the cart stays until the customer says so
  $("[data-sent]").hidden = false;
  render();
  link.focus();
});

$("[data-sent-done]").addEventListener("click", () => {
  cart = {}; save();
  form.reset();
  dlg.close();
  render();
});

/* builder panel; builder3d.js listens to the same events and drops the toppings on the 3D pizza */
let tops = (window.pizzaTops = []);
function paintBuilder() {
  const full = tops.length >= MAX_TOPS;
  $("[data-tops]").innerHTML = Object.entries(TOPS).map(([k, v]) => {
    const on = tops.includes(k);
    return `<button class="tp" type="button" data-top="${k}" aria-pressed="${on}" style="--c:${v.c}"${full && !on ? " disabled" : ""}><span class="sw" aria-hidden="true"></span>${t("top." + k)}<span class="pr">+${zl(v.price)}</span></button>`;
  }).join("");
  $("[data-b-sub]").textContent = t("b.sub", { base: BASE, max: MAX_TOPS });
  $("[data-b-price]").textContent = zl(item(ownId()).price);
  $("[data-b-count]").textContent = full ? t("b.max", { max: MAX_TOPS }) : t("b.count", { n: tops.length, max: MAX_TOPS });
}
const ownId = () => "own:" + Object.keys(TOPS).filter(k => tops.includes(k)).join("+");
function setTops(next) {
  tops = window.pizzaTops = next;
  paintBuilder();
  dispatchEvent(new CustomEvent("pizza:tops", { detail: tops }));
}
$("[data-tops]").addEventListener("click", e => {
  const b = e.target.closest("[data-top]");
  if (!b || b.disabled) return;
  const k = b.dataset.top;
  setTops(tops.includes(k) ? tops.filter(x => x !== k) : [...tops, k]);
  $(`[data-top="${k}"]`).focus(); // the buttons are redrawn; keep keyboard focus on the same one
});
$("[data-b-reset]").addEventListener("click", () => setTops([]));
$("[data-b-add]").addEventListener("click", e => {
  const id = ownId(), btn = e.currentTarget;
  addToCart(id);
  dispatchEvent(new CustomEvent("pizza:added"));
  btn.classList.add("done");
  btn.innerHTML = `<i class="ph ph-check" aria-hidden="true"></i><span data-i18n="added">${t("added")}</span>`;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.classList.remove("done"); btn.innerHTML = `<i class="ph ph-plus" aria-hidden="true"></i><span data-i18n="b.add">${t("b.add")}</span>`; }, 1200);
});

/* the 3D pizza is heavy and far down the page: load it when the section comes near */
new IntersectionObserver(([e], io) => {
  if (e.isIntersecting) { io.disconnect(); import("./builder3d.js"); }
}, { rootMargin: "900px" }).observe($("[data-stage]"));

/* apply language to static text, then re-render dynamic parts */
function applyLang(code) {
  lang = code;
  try { localStorage.setItem("zar-lang", code); } catch {}
  document.documentElement.lang = code;
  document.title = t("meta.title");
  $('meta[name="description"]').content = t("meta.desc");
  $("#lang").value = code;
  $$("[data-i18n]").forEach(el => (el.textContent = t(el.dataset.i18n)));
  $$("[data-i18n-html]").forEach(el => (el.innerHTML = t(el.dataset.i18nHtml)));
  $$("[data-i18n-attr]").forEach(el => el.dataset.i18nAttr.split(",").forEach(pair => {
    const [attr, key] = pair.split(":");
    el.setAttribute(attr, t(key));
  }));
  renderMenu(); paintBuilder(); paintStatus(); fillSlots(); render();
  if (!errEl.hidden) validate();
}
$("#lang").addEventListener("change", e => applyLang(e.target.value));

/* reveal on scroll */
const io = new IntersectionObserver(entries => entries.forEach(en => {
  if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
}), { threshold: .15 });
$$("[data-reveal]").forEach(el => io.observe(el));

applyLang(lang);
setInterval(paintStatus, 60000);
