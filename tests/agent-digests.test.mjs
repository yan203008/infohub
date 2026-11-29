import test from "node:test";
import assert from "node:assert/strict";
import { assemble } from "../scripts/assemble-agent-digests.mjs";

function digest() {
  return {
    date: "2026-11-29", checkedAt: "2026-11-29T11:00:00Z", mode: "daily",
    sources: Object.fromEntries(Object.keys({
      "follow-builders": true, "technical-x": true, papers: true, github: true,
    }).map((key) => [key, { status: "ok", note: "Fetched" }])),
    items: [{
      sourceKey: "follow-builders", title: "Test", summary: "Summary", sourceLabel: "Follow Builders",
      publishedAt: "2026-11-29T09:00:00Z", sourceUrl: "https://x.com/person/status/42",
      tags: ["AI"], paragraphs: ["Verified account update"],
    }],
  };
}
test("keeps existing feed and deduplicates same X post across feeds", () => {
  const base = [{ id: "original", section: "x", digestDate: "2026-11-09", sourceUrl: "https://x.com/person/status/10" }];
  const day = digest();
  day.items.push({ ...day.items[0], sourceKey: "technical-x", sourceUrl: "https://twitter.com/person/status/42" });
  const result = assemble(base, [], [day]);
  assert.equal(result.items.length, 2);
  assert.ok(result.items.some((item) => item.id === "original"));
  assert.equal(result.days[day.date].sources["technical-x"].count, 0);
  assert.equal(result.summaries[0].digestDate, day.date);
});
test("healthy empty feeds are tracked separately from failures and never erase existing data", () => {
  const base = [{ id: "original" }];
  const day = digest();
  day.items = [];
  day.sources.papers.status = "empty";
  day.sources.github.status = "unavailable";
  const result = assemble(base, [], [day]);
  assert.deepEqual(result.items, base);
  assert.equal(result.days[day.date].sources.papers.status, "empty");
  assert.equal(result.days[day.date].sources.github.status, "unavailable");
});
test("rejects source URLs that could run code and items posted after the digest", () => {
  const day = digest();
  day.items[0].sourceUrl = "javascript:alert(1)";
  assert.throws(() => assemble([], [], [day]), /invalid item/);
  day.items[0].sourceUrl = "https://x.com/person/status/42";
  day.items[0].publishedAt = "2026-11-29T12:00:00Z";
  assert.throws(() => assemble([], [], [day]), /invalid item/);
});
test("rejects inconsistent failure metadata", () => {
  const day = digest();
  day.sources["follow-builders"].status = "unavailable";
  assert.throws(() => assemble([], [], [day]), /invalid item/);
});
