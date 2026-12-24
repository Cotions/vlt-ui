import assert from "node:assert/strict";
import { test } from "node:test";
import { createTurns } from "../src/lib/turns.js";

test("turns run a few at a time, in order", () => {
  const takeTurn = createTurns(2, 60000);
  const started = [];
  const done = ["a", "b", "c", "d"].map(n => takeTurn(() => started.push(n)));
  assert.deepEqual(started, ["a", "b"]);
  done[2](); // leaves the line before its turn
  done[0]();
  done[0](); // giving it back twice counts once
  assert.deepEqual(started, ["a", "b", "d"]);
  done[1]();
  done[3]();
});

test("a turn never given back ends by itself", async () => {
  const takeTurn = createTurns(1, 5);
  takeTurn(() => {});
  await new Promise(resolve => { takeTurn(resolve); });
});
