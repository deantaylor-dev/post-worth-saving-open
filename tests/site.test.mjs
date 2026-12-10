import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { onRequest, nextJob } from "../functions/api/[[path]].js";
const { analyze, render } = createRequire(import.meta.url)("../site/checker.js");

// ---- checker ----
test("a diary post grades low and a keepable post grades high", () => {
  const bad = analyze("I'm having a bad day. My work is so tiring and I just want to rest.");
  const good = analyze("Hail last night? Check these 4 spots before you call anyone.\n\n1. Check gutters for loose grit\n2. Feel metal vents for dents\n3. Look at window screens for tears\n4. Look at ceilings for new stains\n\nTake 10 minutes and 1 photo of each.");
  assert.ok(bad.score < 45, "bad " + bad.score);
  assert.ok(good.score >= 85, "good " + good.score);
});
test("points always total 100 and scores stay in range", () => {
  for (const t of ["a", "x".repeat(5000), "save this\n1. a\n2. b\n3. c", "🔥🔥🔥"]) {
    const r = analyze(t);
    assert.equal(r.checks.reduce((s, c) => s + c.max, 0), 100);
    assert.ok(r.score >= 0 && r.score <= 100);
  }
});
test("begging and unproven claims are caught", () => {
  const r = analyze("100 AI tools. Bookmark this!\nGet 3x better results, guaranteed.");
  assert.equal(r.checks.find((c) => c.id === "bait").state, "no");
  assert.equal(r.flags.length, 1);
});
test("empty post and hostile markup are safe", () => {
  assert.equal(analyze("  ").empty, true);
  assert.ok(!render(analyze("<img src=x onerror=alert(1)> 3x")).includes("<img"));
});

const sha = (s) => createHash("sha256").update(s).digest("hex");
// ---- API on a real SQLite database ----
function d1() {
  const sq = new DatabaseSync(":memory:");
  sq.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const prepare = (sql) => {
    let args = {};
    const st = { bind: (...a) => { args = Object.fromEntries(a.map((v, i) => ["?" + (i + 1), v === undefined ? null : v])); return st; },
      first: async () => sq.prepare(sql).get(args) ?? null, all: async () => ({ results: sq.prepare(sql).all(args) }), run: async () => sq.prepare(sql).run(args) };
    return st;
  };
  return { prepare, batch: async (a) => { for (const s of a) await s.run(); }, sq };
}
const make = () => {
  const env = { DB: d1(), ACCESS_HASH: sha("user"), RUNNER_HASH: sha("runner") };
  const call = async (path, method = "GET", body, key = "user") => {
    const u = new URL("https://x/api/" + path);
    const r = await onRequest({ env, params: { path: u.pathname.slice(5).split("/") }, request: new Request(u, { method, headers: { authorization: "Bearer " + key }, body: body && JSON.stringify(body) }) });
    return { status: r.status, body: await r.json() };
  };
  return { env, call };
};
test("no key, wrong key, and swapped keys are refused", async () => {
  const { call, env } = make();
  for (const k of ["", "nope", "runner"]) assert.equal((await call("posts", "GET", null, k)).status, 401);
  assert.equal((await call("runner/next", "POST", {}, "user")).status, 401);
  env.ACCESS_HASH = undefined;
  assert.equal((await call("posts", "GET", null, "")).status, 401);
});
test("trying a key answers yes or no without an error, and opens nothing by itself", async () => {
  const { call, env } = make();
  const ok = async (key, as = "stale") => { const r = await call("key", "POST", { key }, as); assert.equal(r.status, 200); return r.body; };
  assert.deepEqual(await ok("user"), { ok: true });
  for (const k of ["wrong", "", "runner", null, 5, G1]) assert.deepEqual(await ok(k), { ok: false });
  assert.equal((await call("status", "GET", null, "wrong")).status, 401);
  env.ACCESS_HASH = undefined;
  assert.deepEqual(await ok("user"), { ok: false });
});
const G1 = "guest-" + "11111111-1111-4111-8111-111111111111", G2 = "guest-" + "22222222-2222-4222-8222-222222222222";
test("visitors cannot see or touch the owner's work, or each other's", async () => {
  const { call } = make();
  const own = (await call("jobs", "POST", { kind: "write", input: { idea: "secret" } })).body.id;
  const g = (await call("jobs", "POST", { kind: "write", input: { idea: "mine" } }, G1)).body.id;
  assert.equal((await call("jobs/" + own, "GET", null, G1)).status, 404);
  assert.equal((await call("jobs/" + g, "GET", null, G2)).status, 404);
  assert.equal((await call("jobs/" + g, "GET", null, G1)).status, 200);
  assert.deepEqual((await call("jobs?kind=write", "GET", null, G1)).body, []);
  await call("settings", "PUT", { niche: "private" });
  assert.deepEqual((await call("status", "GET", null, G1)).body.settings, {});
  for (const [p, m] of [["posts", "GET"], ["posts", "DELETE"], ["settings", "PUT"]]) assert.equal((await call(p, m, m === "GET" ? null : {}, G1)).status, 403);
  assert.equal((await call("jobs", "POST", { kind: "track", input: {} }, G1)).status, 429);
  assert.equal((await call("status", "GET", null, "guest-x")).status, 401);
});
test("visitor limits hold, and the owner is never locked out by them", async () => {
  const { call, env } = make();
  const w = (k) => call("jobs", "POST", { kind: "write", input: { idea: "x" } }, k);
  for (let i = 0; i < 5; i++) assert.equal((await w(G1)).status, 200);
  assert.equal((await w(G1)).status, 429);
  assert.equal((await w(G2)).status, 429, "same address, new browser");
  const t = Math.floor(Date.now() / 1000);
  for (let i = 0; i < 25; i++) env.DB.sq.prepare("INSERT INTO jobs(id,kind,input,status,created,updated,owner,ip) VALUES(?,'write','{}','done',?,?,?,?)").run("q" + i, t, t, "guest-q" + i, "ip" + i);
  assert.equal((await w("guest-33333333-3333-4333-8333-333333333333")).status, 429);
  const own = (await w("user")).body.id;
  assert.equal((await call("runner/next", "POST", {}, "runner")).body.job.id, own, "owner goes first");
});
test("visitor work is deleted after 30 days and the owner's is kept", async () => {
  const { env } = make();
  for (const o of ["me", G1]) env.DB.sq.prepare("INSERT INTO jobs(id,kind,input,status,created,updated,owner) VALUES(?,'write','{}','done',1,1,?)").run(o, o);
  await nextJob(env.DB);
  assert.deepEqual(env.DB.sq.prepare("SELECT id FROM jobs").all().map((r) => r.id), ["me"]);
});
test("no outside tracking is included", () => {
  for (const f of fs.readdirSync(new URL("../site/", import.meta.url)).filter((f) => /\.(html|js)$/.test(f)))
    assert.ok(!/analytics|widget\/beta/.test(fs.readFileSync(new URL("../site/" + f, import.meta.url), "utf8")), f);
});
test("saving settings reaches the server and never calls itself", () => {
  const src = fs.readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("function save(d)"), src.indexOf("async function api"));
  assert.ok(body.includes('api("settings", "PUT", d)') && body.split("save(").length === 2);
});
test("a job goes out once and its result comes back", async () => {
  const { call } = make();
  const { id } = (await call("jobs", "POST", { kind: "write", input: { idea: "x" } })).body;
  assert.equal((await call("runner/next", "POST", {}, "runner")).body.job.id, id);
  assert.equal((await call("runner/next", "POST", {}, "runner")).body.job, null);
  await call("runner/done", "POST", { id, result: { ok: 1 } }, "runner");
  assert.deepEqual((await call("jobs/" + id)).body.result, { ok: 1 });
  assert.equal((await call("jobs?kind=write")).body.length, 1);
});
test("bad jobs, oversize jobs and runaway use are refused", async () => {
  const { call, env } = make();
  assert.equal((await call("jobs", "POST", { kind: "rm" })).status, 400);
  assert.equal((await call("jobs", "POST", { kind: "write", input: { idea: "x".repeat(20001) } })).status, 400);
  const t = Math.floor(Date.now() / 1000);
  for (let i = 0; i < 200; i++) env.DB.sq.prepare("INSERT INTO jobs(id,kind,input,status,created,updated) VALUES(?,'find','{}','done',?,?)").run("j" + i, t, t);
  assert.equal((await call("jobs", "POST", { kind: "find", input: {} })).status, 429);
});
test("a stuck job fails visibly", async () => {
  const { call, env } = make();
  env.DB.sq.prepare("INSERT INTO jobs(id,kind,input,status,created,updated) VALUES('s','find','{}','running',1,1)").run();
  await call("runner/next", "POST", {}, "runner");
  assert.equal((await call("jobs/s")).body.status, "error");
});
test("tracked posts are measured, re-measured when due, and removable", async () => {
  const { call, env } = make();
  const snapshot = { url: "https://x.com/a/status/1", handle: "a", text: "t", views: 5, likes: 1, bookmarks: 2, replies: 0, reposts: 0, followers: 9 };
  await call("runner/done", "POST", { id: "none", result: { snapshot } }, "runner");
  assert.equal((await call("posts")).body[0].snaps[0].views, 5);
  assert.equal(await nextJob(env.DB), null);
  env.DB.sq.exec("UPDATE posts SET last_try = last_try - 4000");
  assert.equal((await nextJob(env.DB)).kind, "track");
  assert.equal(await nextJob(env.DB), null);
  await call("posts", "DELETE", { url: snapshot.url });
  assert.equal((await call("posts")).body.length, 0);
});
test("the morning search runs at most once a day", async () => {
  const { call, env } = make();
  await call("settings", "PUT", { niche: "roofing", daily: true, seen: 5, lastDaily: "x" });
  const first = await nextJob(env.DB), second = await nextJob(env.DB);
  assert.ok([first, second].filter(Boolean).length <= 1);
});

// ---- beta findings, 2026-12-09 ----
const { xLength } = createRequire(import.meta.url)("../site/checker.js");
test("nonsense in a list does not grade well, and label-style steps do", () => {
  const junk = analyze("asdf 1\n1. x 2\n2. y 3\n3. z 4");
  assert.ok(junk.score < 55, "junk " + junk.score);
  const own = analyze("Hail last night? Check these 4 spots before you call anyone.\n\n1. Gutters: look for loose grit\n2. Metal vents: feel for dents\n3. Window screens: look for tears\n4. Ceilings: look for new stains");
  assert.notEqual(own.checks.find((c) => c.id === "use").state, "no", "the site's own example");
  assert.ok(own.score >= 80, "own " + own.score);
});
test("length is counted the way X counts it", () => {
  assert.equal(xLength("a".repeat(281)), 281);
  assert.equal(xLength("see https://example.com/a/very/long/path/indeed"), 27);
  assert.equal(xLength("🔥"), 2);
  assert.equal(xLength("  hi\n"), 2);
});
test("visitors are not promised tracking they cannot use", () => {
  for (const f of ["index.html", "method.html"]) assert.ok(!/watch the results|records views/.test(fs.readFileSync(new URL("../site/" + f, import.meta.url), "utf8")), f);
});
test("the account type is saved as yes or no", async () => {
  const { call } = make();
  await call("settings", "PUT", { long: "yes" });
  assert.equal((await call("status")).body.settings.long, true);
});
