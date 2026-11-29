import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const sections = {
  x: ["X 推特内容", "green", "中等", 30],
  papers: ["热门论文", "violet", "中高", 65],
  github: ["GitHub Trending", "blue", "中等", 50],
};
const sourceSections = { "follow-builders": "x", "technical-x": "x", papers: "papers", github: "github" };
const statuses = new Set(["ok", "empty", "partial", "unavailable"]);
const text = (s) => typeof s === "string" && s.trim() !== "";
const isoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s))
  && new Date(s).toISOString().slice(0, 10) === s;
const dateCN = (s) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date(s));
const urlOk = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch { return false; }
};

function identity(item) {
  const u = new URL(item.sourceUrl);
  if (item.section === "papers" && /^(arxiv.org|huggingface.co)$/.test(u.hostname))
    return "paper:" + u.pathname.split("/").at(-1).replace(/v\d+$/, "");
  if (item.section === "x" && /^(www\.)?(x|twitter)\.com$/.test(u.hostname)) {
    const status = u.pathname.match(/\/status\/(\d+)/);
    if (status) return "x:" + status[1];
  }
  u.hash = "";
  u.search = "";
  const path = u.pathname.replace(/\/$/, "");
  return u.hostname + (u.hostname === "github.com" ? path.toLowerCase() : path);
}

export function assemble(base, summaries, digests) {
  const items = [...base];
  const seen = new Set(base.filter((item) => urlOk(item.sourceUrl)).map((item) =>
    (item.section === "github" ? item.digestDate + ":" : "") + identity(item)));
  const ids = new Set(base.map((item) => item.id));
  const rollup = new Map(summaries.map((s) => [s.digestDate + ":" + s.section, s]));
  const days = {};
  for (const day of [...digests].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!isoDate(day.date) || Object.hasOwn(days, day.date) || !Array.isArray(day.items)
      || !["daily", "backfill"].includes(day.mode) || !Number.isFinite(Date.parse(day.checkedAt))) {
      throw new Error("Invalid or duplicate digest: " + day.date);
    }
    const accepted = [];
    days[day.date] = { mode: day.mode, checkedAt: day.checkedAt, sources: {} };
    for (const key of Object.keys(sourceSections)) {
      const status = day.sources?.[key];
      if (!statuses.has(status?.status) || !text(status.note)) throw new Error(day.date + ": missing status for " + key);
      days[day.date].sources[key] = { status: status.status, note: status.note, count: 0 };
    }
    for (const entry of day.items) {
      const section = Object.hasOwn(sourceSections, entry.sourceKey) ? sourceSections[entry.sourceKey] : undefined;
      if (!section || !text(entry.title) || !text(entry.summary) || !text(entry.sourceLabel)
        || !urlOk(entry.sourceUrl) || !Number.isFinite(Date.parse(entry.publishedAt))
        || dateCN(entry.publishedAt) > day.date || Date.parse(entry.publishedAt) > Date.parse(day.checkedAt)
        || !["ok", "partial"].includes(day.sources[entry.sourceKey].status)
        || !Array.isArray(entry.tags) || !entry.tags.every(text)
        || !Array.isArray(entry.paragraphs) || !entry.paragraphs.length || !entry.paragraphs.every(text)
        || !(entry.externalLinks ?? []).every((link) => text(link.label) && urlOk(link.url))) {
        throw new Error(day.date + ": invalid item " + (entry.title ?? "(no title)"));
      }
      const item = {
        section, digestDate: day.date, publishedDate: dateCN(entry.publishedAt).slice(5).replace("-", "/"),
        time: day.mode === "backfill" ? "历史补录" : "本次更新", readTime: "1 分钟", accent: sections[section][1],
        inRecentWindow: true, title: entry.title, summary: entry.summary, tags: entry.tags,
        paragraphs: entry.paragraphs, source: entry.sourceKey === "follow-builders" ? "builder" : "daily",
        sourceLabel: entry.sourceLabel, sourceUrl: entry.sourceUrl, publishedAt: entry.publishedAt,
        ...(entry.externalLinks?.length ? { externalLinks: entry.externalLinks } : {}),
        ...(entry.facts?.length ? { facts: entry.facts } : {}),
      };
      const key = (section === "github" ? day.date + ":" : "") + identity(item);
      if (seen.has(key)) continue;
      item.id = "agent:" + encodeURIComponent(key);
      if (ids.has(item.id)) throw new Error("Duplicate ID: " + item.id);
      seen.add(key); ids.add(item.id); accepted.push(item); items.push(item);
      days[day.date].sources[entry.sourceKey].count++;
    }
    for (const [section, [label, , technicalLevel, technicalPercentage]] of Object.entries(sections)) {
      const entries = accepted.filter((item) => item.section === section);
      if (!entries.length) continue;
      const notes = Object.entries(sourceSections).filter(([, s]) => s === section)
        .map(([key]) => days[day.date].sources[key])
        .filter((source) => ["partial", "unavailable"].includes(source.status)).map((source) => source.note);
      rollup.set(day.date + ":" + section, {
        section, digestDate: day.date, label, technicalLevel, technicalPercentage, trends: [],
        overview: day.overviews?.[section] || ("收录 " + entries.length + " 条：" + entries.map((item) => item.title).join("；")),
        value: notes.join(" ") || "可从各条原文进一步了解。",
      });
    }
  }
  return {
    items: items.sort((a, b) => String(b.publishedAt ?? b.digestDate).localeCompare(String(a.publishedAt ?? a.digestDate))),
    summaries: [...rollup.values()],
    days,
  };
}

async function build(checkOnly) {
  const json = async (...path) => JSON.parse(await readFile(join(root, ...path), "utf8"));
  const folder = join(root, "content", "daily");
  const files = (await readdir(folder)).filter((name) => name.endsWith(".json")).sort();
  const inputs = await Promise.all(files.map(async (name) => {
    const day = await json("content", "daily", name);
    if (day.date + ".json" !== name) throw new Error("Digest filename mismatch: " + name);
    return day;
  }));
  const result = assemble(await json("app", "generated-feed.json"), await json("app", "generated-section-summaries.json"), inputs);
  const totals = Object.fromEntries(Object.entries(result.days).map(([day, value]) =>
    [day, Object.values(value.sources).reduce((sum, source) => sum + source.count, 0)]));
  console.log(JSON.stringify(totals));
  if (checkOnly) return;
  const dist = join(root, "dist-pages");
  await readFile(join(dist, "index.html"), "utf8"); // Never mask a missing front-end build.
  const save = (destination, value) => writeFile(join(dist, destination), JSON.stringify(value, null, 2) + "\n");
  const months = new Map();
  for (const item of result.items) {
    if (!item.digestDate || item.section === "reading" || String(item.id).startsWith("manual-")) continue;
    const month = item.digestDate.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(item);
  }
  await mkdir(join(dist, "archive", "daily"), { recursive: true });
  await Promise.all([
    save("generated-feed.json", result.items), save("generated-section-summaries.json", result.summaries),
    save("daily-status.json", result.days),
    ...[...months].map(([month, list]) => save("archive/daily/" + month + ".json", list)),
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await build(process.argv.includes("--check"));
