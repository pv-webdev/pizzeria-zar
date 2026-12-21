"use strict";
// Opening hours and order times. All of it runs on the pizzeria's clock (Warsaw), not the visitor's.
const Hours = (() => {
  // day index: 0 = Sunday; null = closed
  const HOURS = { 0: [13, 21], 1: null, 2: [12, 22], 3: [12, 22], 4: [12, 22], 5: [12, 23], 6: [12, 23] };
  const LAST_ORDER_MIN = 30, STEP = 15;
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const pad = n => String(n).padStart(2, "0");
  const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Warsaw", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" });
  function clock(now = new Date()) {
    const p = Object.fromEntries(fmt.formatToParts(now).map(x => [x.type, x.value]));
    return { day: DAYS.indexOf(p.weekday), mins: +p.hour * 60 + +p.minute };
  }
  // { open, until } or { open: false, inDays, day, at }
  function status(now) {
    const { day, mins } = clock(now), h = HOURS[day];
    if (h && mins >= h[0] * 60 && mins < h[1] * 60) return { open: true, until: hhmm(h[1] * 60) };
    for (let i = 0; i < 8; i++) {
      const d = (day + i) % 7, dh = HOURS[d];
      if (dh && !(i === 0 && mins >= dh[0] * 60)) return { open: false, inDays: i, day: d, at: hhmm(dh[0] * 60) };
    }
  }
  // Times to order for: the rest of today, or the whole next opening day once today is over (or closed).
  // value is "asap" or "<weekday> <hh:mm>", so a page left open past midnight can't turn "today" into tomorrow.
  function slots(now) {
    const { day, mins } = clock(now), h = HOURS[day], out = [];
    const add = (d, inDays, from) => {
      for (let m = from; m <= HOURS[d][1] * 60 - STEP; m += STEP) out.push({ value: `${d} ${hhmm(m)}`, day: d, inDays, time: hhmm(m) });
    };
    if (h && mins <= h[1] * 60 - LAST_ORDER_MIN) {
      if (mins >= h[0] * 60) out.push({ value: "asap" });
      add(day, 0, Math.max(h[0] * 60 + 30, Math.ceil((mins + 45) / STEP) * STEP));
      if (out.length) return out;
    }
    for (let i = 1; i < 8; i++) {
      const d = (day + i) % 7;
      if (HOURS[d]) { add(d, i, HOURS[d][0] * 60 + 30); return out; }
    }
    return out;
  }
  return { status, slots };
})();
if (typeof module !== "undefined") module.exports = Hours;
