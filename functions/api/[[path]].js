// App API. Holds no vendor keys: jobs queue here, a worker on the owner's PC runs them.
const KINDS = new Set(["find", "write", "profile", "track"]);
const DAILY_JOBS = 200; // runaway stop, about 10x a heavy day
// Visitors use the app free, so their jobs are capped to keep the owner's bill small.
const GUEST = { kinds: new Set(["find", "write", "profile"]), each: 5, all: 25, finds: 6 };
const MAX_INPUT = 20000;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const now = () => Math.floor(Date.now() / 1000);

// Only SHA-256 fingerprints of the two keys live here; the keys stay in your private keys.env file.
async function same(key, fingerprint) {
  if (!key || !fingerprint) return false;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  const hex = Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
  let diff = hex.length ^ fingerprint.length;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ fingerprint.charCodeAt(i);
  return diff === 0;
}
const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
const day = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
const hour = () => Number(new Date().toLocaleString("en-US", { timeZone: "America/Chicago", hour: "2-digit", hourCycle: "h23" }));

async function digest(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Returns a plain refusal, or null when the visitor may run the job.
async function guestLimit(db, kind, owner, ip) {
  if (!GUEST.kinds.has(kind)) return "That part of the app is private.";
  const n = async (where, ...v) => (await db.prepare("SELECT COUNT(*) n FROM jobs WHERE owner!='me' AND created > ?1" + where).bind(now() - 86400, ...v).first()).n;
  if ((await n(" AND (owner=?2 OR (ip!='' AND ip=?3))", owner, ip)) >= GUEST.each) return "You have used today's " + GUEST.each + " free tries. Come back tomorrow. The post checker has no limit.";
  if ((await n("")) >= GUEST.all || (kind === "find" && (await n(" AND kind='find'")) >= GUEST.finds)) return "Today's free tries are all used up. Come back tomorrow. The post checker has no limit.";
  return null;
}

async function getSettings(db) {
  const { results } = await db.prepare("SELECT k,v FROM settings").all();
  return Object.fromEntries(results.map((r) => [r.k, JSON.parse(r.v)]));
}
const setSetting = (db, k, v) => db.prepare("INSERT INTO settings(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind(k, JSON.stringify(v)).run();
const addJob = async (db, kind, input, owner = "me", ip = "") => {
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO jobs(id,kind,input,status,created,updated,owner,ip) VALUES(?1,?2,?3,'queued',?4,?4,?5,?6)").bind(id, kind, JSON.stringify(input), now(), owner, ip).run();
  return id;
};

// Claims one queued job. With nothing queued, adds whatever is due on its own.
export async function nextJob(db) {
  const t = now();
  await db.prepare("UPDATE jobs SET status='error', error='The worker stopped before finishing. Try again.', updated=?1 WHERE status='running' AND updated < ?2").bind(t, t - 900).run();
  await db.prepare("DELETE FROM jobs WHERE owner!='me' AND created < ?1").bind(t - 2592000).run();
  const claim = () => db.prepare("UPDATE jobs SET status='running', updated=?1 WHERE id=(SELECT id FROM jobs WHERE status='queued' ORDER BY owner='me' DESC, created LIMIT 1) AND status='queued' RETURNING id,kind,input").bind(t).first();
  let job = await claim();
  if (job) return job;
  const used = await db.prepare("SELECT COUNT(*) n FROM jobs WHERE created > ?1").bind(t - 86400).first();
  if (used.n >= DAILY_JOBS) return null;
  const s = await getSettings(db);
  if (s.niche && s.daily && s.lastDaily !== day() && hour() >= 6) {
    await setSetting(db, "lastDaily", day());
    await addJob(db, "find", { niche: s.niche, auto: true });
    return claim();
  }
  // New posts are measured hourly for 3 days, then every 6 hours to day 14.
  const due = await db.prepare(
    "SELECT url FROM posts WHERE created > ?1 - 1209600 AND last_try < ?1 - (CASE WHEN created > ?1 - 259200 THEN 3600 ELSE 21600 END) ORDER BY last_try LIMIT 1").bind(t).first();
  if (due) {
    await db.prepare("UPDATE posts SET last_try=?1 WHERE url=?2").bind(t, due.url).run();
    await addJob(db, "track", { url: due.url, auto: true });
    return claim();
  }
  return null;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  const parts = params.path || [];
  const [a, b] = parts;
  const m = request.method;
  try {
    if (a === "runner") {
      if (!(await same(bearer(request), env.RUNNER_HASH))) return json({ error: "no" }, 401);
      if (b === "next" && m === "POST") {
        await setSetting(db, "seen", now());
        const job = await nextJob(db);
        return json({ job: job ? { ...job, input: JSON.parse(job.input) } : null });
      }
      if (b === "done" && m === "POST") {
        const d = await request.json();
        await db.prepare("UPDATE jobs SET status=?2, result=?3, error=?4, updated=?5 WHERE id=?1")
          .bind(d.id, d.error ? "error" : "done", d.result ? JSON.stringify(d.result) : null, d.error || null, now()).run();
        const s = d.result && d.result.snapshot;
        if (s) {
          await db.batch([
            db.prepare("INSERT INTO posts(url,handle,text,created,last_try) VALUES(?1,?2,?3,?4,?4) ON CONFLICT(url) DO UPDATE SET handle=?2, text=?3, last_try=?4").bind(s.url, s.handle, s.text, now()),
            db.prepare("INSERT INTO snaps(url,ts,views,likes,bookmarks,replies,reposts,followers) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)").bind(s.url, now(), s.views, s.likes, s.bookmarks, s.replies, s.reposts, s.followers),
          ]);
        }
        return json({ ok: true });
      }
      return json({ error: "not found" }, 404);
    }

    // Typing a wrong key is an ordinary answer, not a failure: a 401 here gets reported as an app bug.
    if (a === "key" && m === "POST") {
      const { key } = await request.json();
      return json({ ok: await same(typeof key === "string" ? key : "", env.ACCESS_HASH) });
    }
    const token = bearer(request);
    const mine = await same(token, env.ACCESS_HASH);
    if (!mine && !/^guest-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(token)) return json({ error: "This key does not open the app." }, 401);
    const owner = mine ? "me" : token;
    if (a === "status") {
      const s = await getSettings(db);
      const busy = await db.prepare("SELECT 1 x FROM jobs WHERE status='running' AND updated > ?1").bind(now() - 900).first();
      return json({ online: !!busy || now() - (s.seen || 0) < 60, seen: s.seen || 0, guest: !mine, settings: mine ? s : {} });
    }
    if (a === "jobs" && m === "POST") {
      const { kind, input } = await request.json();
      const body = JSON.stringify(input || {});
      if (!KINDS.has(kind)) return json({ error: "Unknown job." }, 400);
      if (body.length > MAX_INPUT) return json({ error: "That is too long. Keep it under 20,000 characters." }, 400);
      const used = await db.prepare("SELECT COUNT(*) n FROM jobs WHERE created > ?1").bind(now() - 86400).first();
      if (used.n >= DAILY_JOBS) return json({ error: "The app has run 200 jobs in a day, so it stopped itself. It opens again as the oldest ones age out." }, 429);
      if (mine) return json({ id: await addJob(db, kind, input || {}) });
      const ip = (await digest(day() + (request.headers.get("cf-connecting-ip") || ""))).slice(0, 24);
      const no = await guestLimit(db, kind, owner, ip);
      return no ? json({ error: no }, 429) : json({ id: await addJob(db, kind, { ...input, auto: false }, owner, ip) });
    }
    if (a === "jobs" && b) {
      const j = await db.prepare("SELECT id,kind,input,status,result,error,created FROM jobs WHERE id=?1 AND owner=?2").bind(b, owner).first();
      return j ? json({ ...j, input: JSON.parse(j.input), result: j.result ? JSON.parse(j.result) : null }) : json({ error: "not found" }, 404);
    }
    if (a === "jobs") {
      const kind = new URL(request.url).searchParams.get("kind");
      const { results } = await db.prepare("SELECT id,kind,input,status,created FROM jobs WHERE kind=?1 AND owner=?2 AND status='done' ORDER BY created DESC LIMIT 15").bind(kind, owner).all();
      return json(results.map((r) => ({ ...r, input: JSON.parse(r.input) })));
    }
    if (!mine) return json({ error: "That part of the app is private." }, 403);
    if (a === "posts" && m === "DELETE") {
      const { url } = await request.json();
      await db.batch([db.prepare("DELETE FROM posts WHERE url=?1").bind(url), db.prepare("DELETE FROM snaps WHERE url=?1").bind(url)]);
      return json({ ok: true });
    }
    if (a === "posts") {
      const posts = (await db.prepare("SELECT * FROM posts ORDER BY created DESC LIMIT 50").all()).results;
      const snaps = (await db.prepare("SELECT * FROM snaps ORDER BY ts").all()).results;
      return json(posts.map((p) => ({ ...p, snaps: snaps.filter((s) => s.url === p.url) })));
    }
    if (a === "settings" && m === "PUT") {
      const d = await request.json();
      for (const k of ["niche", "daily", "handle", "audience", "long"]) if (k in d) await setSetting(db, k, k === "daily" || k === "long" ? !!d[k] : String(d[k]).slice(0, 500));
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "Something broke on our side. Try again in a minute." }, 500);
  }
}
