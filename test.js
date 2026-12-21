// Run: node test.js
const assert = require("assert");
const { status, slots } = require("./hours.js");
const at = iso => new Date(iso); // explicit offsets: the result must not depend on this computer's time zone

// Monday (closed): the shop still takes orders, for Tuesday
let s = slots(at("2026-12-21T18:00:00+01:00"));
assert.deepStrictEqual(s[0], { value: "2 12:30", day: 2, inDays: 1, time: "12:30" });
assert.strictEqual(s.at(-1).time, "21:45");
assert.deepStrictEqual(status(at("2026-12-21T18:00:00+01:00")), { open: false, inDays: 1, day: 2, at: "12:00" });

// Friday evening: as soon as possible, then today's quarters
s = slots(at("2026-12-18T18:07:00+01:00"));
assert.strictEqual(s[0].value, "asap");
assert.strictEqual(s[1].value, "5 19:00");
assert.ok(s.slice(1).every(x => x.inDays === 0));
assert.deepStrictEqual(status(at("2026-12-18T18:07:00+01:00")), { open: true, until: "23:00" });

// after the last order: Saturday 22:45 offers Sunday, Sunday night skips Monday
assert.strictEqual(slots(at("2026-12-19T22:45:00+01:00"))[0].value, "0 13:30");
assert.strictEqual(slots(at("2026-12-20T23:30:00+01:00"))[0].value, "2 12:30");
assert.strictEqual(slots(at("2026-12-20T23:30:00+01:00"))[0].inDays, 2);

// before opening: today, no "as soon as possible"
assert.strictEqual(slots(at("2026-12-22T08:00:00+01:00"))[0].value, "2 12:30");
assert.strictEqual(slots(at("2026-12-22T08:00:00+01:00"))[0].inDays, 0);

// Warsaw clock whatever the offset of the visitor, summer time included
assert.deepStrictEqual(slots(at("2026-12-18T12:07:00-05:00")), slots(at("2026-12-18T18:07:00+01:00")));
assert.deepStrictEqual(status(at("2026-07-17T10:30:00Z")), { open: true, until: "23:00" }); // 12:30 in Warsaw
assert.strictEqual(status(at("2026-01-16T10:30:00Z")).open, false); // 11:30 in Warsaw

// every quarter of a week has something to pick
for (let i = 0; i < 7 * 96; i++) assert.ok(slots(new Date(Date.UTC(2026, 11, 14) + i * 9e5)).length, "empty list " + i);
console.log("ok");
