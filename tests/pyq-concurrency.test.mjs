import test from "node:test";
import assert from "node:assert/strict";
import { play } from "../app/api/pyq.mjs";

function memorySql(seed) {
  const rows = new Map(Object.entries(seed).map(([id, value]) => [id, JSON.stringify(value)]));
  const sql = (statement, ...values) => ({
    async first() {
      if (statement.startsWith("select value")) {
        const value = rows.get(values[0]);
        return value === undefined ? null : { value };
      }
      return null;
    },
    async run() {
      if (statement.startsWith("update arena_settings set value=? where id=? and value=?")) {
        const [next, id, expected] = values;
        if (rows.get(id) !== expected) return { meta: { changes: 0 }, changes: 0 };
        rows.set(id, next);
        return { meta: { changes: 1 }, changes: 1 };
      }
      if (statement.startsWith("insert into arena_settings")) {
        const [id, value] = values;
        if (rows.has(id)) throw new Error("duplicate room");
        rows.set(id, value);
        return { meta: { changes: 1 }, changes: 1 };
      }
      throw new Error("Unexpected SQL: " + statement);
    },
  });
  sql.read = (id) => JSON.parse(rows.get(id));
  return sql;
}

const bank = [
  { n: 1, key: "A", num: false },
  { n: 2, key: "B", num: false },
  { n: 3, key: "C", num: false },
  { n: 4, key: "D", num: false },
];

test("simultaneous PYQ room joins preserve every participant", async () => {
  const code = "ABCDEF123456";
  const sql = memorySql({
    ["pyq:" + code]: {
      mode: "group", minutes: 20, ids: [1, 2, 3, 4],
      people: [{ uid: "host", a: {}, done: false }],
      created: Date.now(), start: 0,
    },
  });
  const joins = await Promise.all(
    ["p1", "p2", "p3", "p4"].map((uid) =>
      play(bank, sql, uid, "join", code)),
  );
  assert.ok(joins.every((result) => !result.error));
  const room = sql.read("pyq:" + code);
  assert.equal(room.people.length, 5);
  assert.deepEqual(new Set(room.people.map((person) => person.uid)),
    new Set(["host", "p1", "p2", "p3", "p4"]));
});

test("simultaneous answer saves do not erase another player's answers", async () => {
  const code = "ABCDEF123456";
  const sql = memorySql({
    ["pyq:" + code]: {
      mode: "group", minutes: 20, ids: [1, 2, 3, 4],
      people: [
        { uid: "host", a: {}, done: false },
        { uid: "guest", a: {}, done: false },
      ],
      created: Date.now(), start: Date.now(),
    },
  });
  const results = await Promise.all([
    play(bank, sql, "host", "save", code, {}, { 1: "A" }),
    play(bank, sql, "guest", "save", code, {}, { 2: "B" }),
  ]);
  assert.ok(results.every((result) => !result.error));
  const room = sql.read("pyq:" + code);
  assert.equal(room.people.find((p) => p.uid === "host").a[1], "A");
  assert.equal(room.people.find((p) => p.uid === "guest").a[2], "B");
});

test("repeated joins by the same user do not create duplicate players", async () => {
  const code = "ABCDEF123456";
  const sql = memorySql({
    ["pyq:" + code]: {
      mode: "group", minutes: 20, ids: [1],
      people: [{ uid: "host", a: {}, done: false }],
      created: Date.now(), start: 0,
    },
  });
  await Promise.all(Array.from({ length: 3 }, () =>
    play(bank, sql, "guest", "join", code)));
  const room = sql.read("pyq:" + code);
  assert.equal(room.people.filter((p) => p.uid === "guest").length, 1);
});
