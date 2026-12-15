import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bandsProblem, byRating, DEFAULT_RATING, DEFAULT_RATING_COLORS,
  ratingBand, ratingFilter, ratingFromClick, ratingFromKey, ratingLabel,
  ratingMatch, ratingsOn, ratingStyle, starFills, starsShort, starsText, withBand,
} from "../src/lib/rating.js";

test("rating helpers format half-star ratings", () => {
  assert.equal(ratingLabel(7), "Rating: 3.5 of 5");
  assert.equal(ratingLabel(10), "Rating: 5 of 5");
  assert.equal(ratingLabel(null), "Not rated");
  assert.equal(starsText(1), "0.5");
  assert.deepEqual([1, 7, 8, 10].map(starsShort), ["½", "3½", "4", "5"]);
  assert.deepEqual(starFills(7), [1, 1, 1, 0.5, 0]);
  assert.deepEqual(starFills(null), [0, 0, 0, 0, 0]);
});

test("click and keyboard interactions update or clear rating", () => {
  assert.equal(ratingFromClick(null, 3, true), 7);
  assert.equal(ratingFromClick(7, 3, true), null);
  assert.equal(ratingFromKey(null, "ArrowRight"), 1);
  assert.equal(ratingFromKey(1, "ArrowDown"), 1);
  assert.equal(ratingFromKey(5, "Delete"), null);
  assert.equal(ratingFromKey(5, "a"), undefined);
});

test("ratingBand and ratingStyle support both strict and defaultOn modes", () => {
  assert.equal(DEFAULT_RATING, DEFAULT_RATING_COLORS);
  assert.equal(ratingsOn(undefined), true);
  assert.equal(ratingsOn({ enabled: false }), false);
  assert.equal(ratingBand(8, undefined), null);
  assert.equal(ratingBand(8, undefined, { defaultOn: true }).color, "#5cb85c");
  assert.deepEqual(ratingStyle(10, DEFAULT_RATING), {
    className: " is-rated is-top-band",
    style: { "--rating-color": "#d4af37" },
  });
});

test("band validation, addition, sorting, and filtering work", () => {
  assert.equal(bandsProblem(DEFAULT_RATING.bands), null);
  assert.match(bandsProblem([]), /at least one/);
  assert.equal(withBand([{ min: 10, color: "#fff000" }]), null);
  assert.equal(ratingFilter("7"), "7");
  assert.equal(ratingFilter("99"), null);
  assert.equal(ratingMatch({ rating: 7 }, "6"), true);
  assert.equal(ratingMatch({ rating: null }, ""), true);
  const sorted = [{ name: "B", rating: 4 }, { name: "A", rating: 8 }].sort(byRating);
  assert.equal(sorted[0].name, "A");
});
