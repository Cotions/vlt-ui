/* Creator / artist ratings: 1 to 10 (the half stars of five; 7 is 3.5 stars),
   null for not rated; and rating colour bands for card borders. */

export const MAX_RATING = 10;
export const MAX_BANDS = 10;

export const DEFAULT_RATING = {
  enabled: true,
  bands: [
    { min: 1, color: "#d9534f" },
    { min: 4, color: "#f0ad4e" },
    { min: 6, color: "#e6c84a" },
    { min: 8, color: "#5cb85c" },
    { min: 10, color: "#d4af37" },
  ],
};

export const DEFAULT_RATING_COLORS = DEFAULT_RATING;

// Ratings are on unless settings explicitly say off (an old backend sends none).
export const ratingsOn = settings => settings?.enabled !== false;

// 7 -> "3.5"; 8 -> "4".
export const starsText = r => String(r / 2);

// Short, for a threshold or a filter: 7 -> "3½", 1 -> "½", 8 -> "4".
export const starsShort = r => `${Math.floor(r / 2) || ""}${r % 2 ? "½" : ""}`;

// What a screen reader hears: "Rating: 3.5 of 5", "Not rated".
export const ratingLabel = r => (r ? `Rating: ${starsText(r)} of 5` : "Not rated");

// Each of the five stars: 1 full, 0.5 half, 0 empty.
export function starFills(r) {
  return [0, 1, 2, 3, 4].map(i => Math.max(0, Math.min(1, ((r || 0) - i * 2) / 2)));
}

/* A click on star `index` (0 to 4), on its left half or not: the rating it
   gives, or null when that is the rating already (a second click clears it). */
export function ratingFromClick(current, index, leftHalf) {
  const r = index * 2 + (leftHalf ? 1 : 2);
  return r === current ? null : r;
}

// A key on the widget: arrows go up or down half a star, Home/End to the ends,
// Delete or Backspace clears. undefined when the key does nothing.
export function ratingFromKey(current, key) {
  const r = current || 0;
  if (key === "ArrowRight" || key === "ArrowUp") return Math.min(MAX_RATING, r + 1);
  if (key === "ArrowLeft" || key === "ArrowDown") return r ? Math.max(1, r - 1) : null;
  if (key === "Home") return 1;
  if (key === "End") return MAX_RATING;
  if (key === "Delete" || key === "Backspace") return null;
  return undefined;
}

/* The band a rating takes: the one with the highest min at or below it (with
   its index), or null: not rated, below the first band, or switched off. */
export function ratingBand(rating, colors, { defaultOn = false } = {}) {
  if (!rating) return null;
  if (defaultOn ? !ratingsOn(colors) : !colors?.enabled) return null;
  const bands = colors?.bands || (defaultOn ? DEFAULT_RATING.bands : []);
  for (let i = bands.length - 1; i >= 0; i--) {
    if (bands[i].min <= rating) return { ...bands[i], index: i, top: i === bands.length - 1 };
  }
  return null;
}

// A card's border for its rating: a class and the CSS variable that colors it.
export function ratingStyle(rating, colors, opts) {
  const band = ratingBand(rating, colors, opts);
  if (!band) return { className: "", style: undefined };
  return {
    className: ` is-rated${band.top ? " is-top-band" : ""}`,
    style: { "--rating-color": band.color },
  };
}

/* Validation for edited rating bands; returns an error message or null. */
export function bandsProblem(bands) {
  if (!bands.length) return "Keep at least one band";
  if (bands.length > MAX_BANDS) return `At most ${MAX_BANDS} bands`;
  for (let i = 0; i < bands.length; i++) {
    const { min, color } = bands[i];
    if (!Number.isInteger(min) || min < 1 || min > MAX_RATING) return "Thresholds go from ½ to 5 stars";
    if (i > 0 && min <= bands[i - 1].min) return "Each band must start above the one before it";
    if (!/^#[0-9a-fA-F]{6}$/.test(color || "")) return "Colors must be #rrggbb";
  }
  return null;
}

// A band added at the end: half a star above the last. null when none fits.
export function withBand(bands) {
  if (bands.length >= MAX_BANDS) return null;
  const last = bands[bands.length - 1];
  if (!last) return [{ min: 1, color: "#d9534f" }];
  if (last.min < MAX_RATING) return [...bands, { min: last.min + 1, color: last.color }];
  return null;
}

/* Sort and filter helpers. */
export const RATING_FILTERS = ["", ...Array.from({ length: MAX_RATING }, (_, i) => String(i + 1))];
export const ratingFilter = v => (RATING_FILTERS.includes(v) ? v : null);
export function ratingMatch(p, f) {
  if (f == null) return true;
  if (f === "") return !p.rating;
  return (p.rating || 0) >= Number(f);
}
export function byRating(a, b) {
  return (b.rating || 0) - (a.rating || 0) || a.name.localeCompare(b.name);
}
