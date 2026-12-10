(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, esc = Checker.esc, settings = {}, view = $("view"), run = 0;
  var fmt = function (n) { return n === null || n === undefined ? "unknown" : Number(n).toLocaleString("en-US"); };
  var ago = function (ts) { return new Date(ts * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  // A private link carries the key after #k=, which browsers never send to a server.
  var m = location.hash.match(/^#k=([\w-]+)/);
  if (m) { localStorage.setItem("pws", m[1]); history.replaceState(null, "", location.pathname + "#find"); }

  // No key: a visitor gets a private, random name so their work stays separate.
  if (!localStorage.getItem("pws_guest")) localStorage.setItem("pws_guest", "guest-" + crypto.randomUUID());
  var token = function () { return localStorage.getItem("pws") || localStorage.getItem("pws_guest"); }, guest = false;
  function save(d) {
    if (guest) { Object.assign(settings, d); localStorage.setItem("pws_settings", JSON.stringify(settings)); return Promise.resolve(); }
    return api("settings", "PUT", d);
  }

  async function api(path, method, body) {
    var r = await fetch("/api/" + path, { method: method || "GET", headers: { authorization: "Bearer " + token(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    var d = await r.json();
    if (r.status === 401) { lock(d.error); throw new Error(d.error); }
    if (!r.ok) throw new Error(d.error);
    return d;
  }
  function lock(msg) { $("app").hidden = true; $("lock").hidden = false; $("lockmsg").textContent = msg || ""; }
  $("lockform").addEventListener("submit", async function (e) {
    e.preventDefault(); $("lockmsg").textContent = "";
    var key = $("key").value.trim();
    try {
      if (!(await api("key", "POST", { key: key })).ok) { lock("This key does not open the app."); return; }
    } catch (err) { lock(err.message || "Could not reach the app."); return; }
    localStorage.setItem("pws", key); start();
  });
  // A bad saved key would otherwise lock this browser out of the free version too.
  document.querySelector("#lock a[href='app.html']").addEventListener("click", function () { localStorage.removeItem("pws"); });

  async function status() {
    try {
      var s = await api("status"); if (!s.guest) settings = s.settings;
      $("state").textContent = s.online ? (s.guest ? "Free to try, 5 tries a day." : "Ready.") : "The computer that does the work is offline. Jobs wait in line until it is back.";
    } catch (e) { $("state").textContent = e.message; }
  }
  function say(el, text, bad) { el.innerHTML = text ? '<p class="msg' + (bad ? " bad" : "") + '" role="' + (bad ? "alert" : "status") + '">' + esc(text) + "</p>" : ""; }

  // What was typed, and the job in progress, survive a change of tab or a reload.
  var ABOUT = { find: "This takes one to two minutes because each post is measured one at a time.", write: "Drafts usually take under a minute.", profile: "Reading the profile and recent posts.", track: "Reading the post." };
  function stored(k) { try { return JSON.parse(sessionStorage.getItem(k)) || null; } catch (e) { return null; } }
  function pending(kind) { var p = stored("job_" + kind); return p && p.who === token() && Date.now() - p.began < 1200000 ? p : null; }
  function keep(kind, ids) {
    var old = stored("form_" + kind) || {};
    ids.forEach(function (id) { if (typeof old[id] === "string") $(id).value = old[id]; });
    $("f").addEventListener("input", function () { var v = {}; ids.forEach(function (id) { v[id] = $(id).value; }); sessionStorage.setItem("form_" + kind, JSON.stringify(v)); });
  }
  // Queue a job and wait for it, or go back to waiting for one already running. Leaving the tab stops the wait, not the job.
  async function job(kind, input, box, btn) {
    var mine = run, about = ABOUT[kind], p = input ? null : pending(kind); btn.disabled = true;
    try {
      if (!p) {
        p = { id: (await api("jobs", "POST", { kind: kind, input: input })).id, began: Date.now(), who: token() };
        sessionStorage.setItem("job_" + kind, JSON.stringify(p));
        if (mine !== run) return null;
      }
      var id = p.id, began = p.began;
      say(box, "Working. " + about);
      for (;;) {
        await new Promise(function (r) { setTimeout(r, 2000); });
        if (mine !== run) return null;
        var j = await api("jobs/" + id);
        if (mine !== run) return null;
        if (j.status !== "queued" && j.status !== "running") sessionStorage.removeItem("job_" + kind);
        if (j.status === "done") { say(box, ""); return j.result; }
        if (j.status === "error") throw new Error(j.error);
        say(box, (j.status === "queued" ? "In line. " : "Working. ") + about + " " + Math.round((Date.now() - began) / 1000) + " seconds so far.");
      }
    } catch (e) { if (mine === run && e.message === "not found") sessionStorage.removeItem("job_" + kind); if (mine === run) say(box, e.message === "not found" ? "That one is gone from our server. Please try again." : e.message || "Could not reach the app. Check your connection.", true); return null; }
    finally { btn.disabled = false; }
  }

  // ---------- Find ----------
  function postHtml(p, n) {
    return '<article class="post"><p class="nums">' + fmt(p.views) + " views, " + fmt(p.followers) + " followers, " + fmt(p.bookmarks) + " bookmarks, " + fmt(p.likes) + " likes, " + fmt(p.replies) + " replies</p>" +
      (p.missed && p.missed.length ? "<p><strong>Missed one test:</strong> " + esc(p.missed[0]) + "</p>" : "") +
      "<pre>" + esc(p.text) + '</pre><p><a href="' + esc(p.url) + '" target="_blank" rel="noopener">See it on X</a>, by @' + esc(p.handle) + "</p>" +
      (p.borrow ? "<p><strong>" + esc(p.format) + ".</strong> " + esc(p.why) + "</p><p><strong>What to borrow:</strong> " + esc(p.borrow) + '</p><button class="btn plain small" data-borrow="' + n + '">Use this structure</button>' : "") + "</article>";
  }
  function findHtml(r, box) {
    var all = r.matches.concat(r.near), s = r.reality, side = function (x) { return x.posts ? x.over10k + " of " + x.posts + " passed 10,000 views (middle post: " + fmt(x.median) + ")" : "none found"; };
    box.innerHTML = "<h2>" + (r.matches.length ? r.matches.length + " post" + (r.matches.length === 1 ? "" : "s") + " passed all four tests" : "Nothing passed all four tests this week") + "</h2><p>Looked at " + r.searched + " posts about " + esc(r.niche) + ". " + r.small + " came from accounts under 10,000 followers, and " + (r.measured - r.unmeasured) + " of those were measured.</p>" +
      '<div class="msg"><strong>Did saved posts travel further?</strong><br>More bookmarks than likes: ' + side(s.saved) + "<br>More likes than bookmarks: " + side(s.liked) + "<br><span class=muted>A few dozen posts is a hint, not proof.</span></div>" +
      r.matches.map(function (p, n) { return postHtml(p, n); }).join("") + (r.near.length ? "<h2>Close calls</h2>" + r.near.map(function (p, n) { return postHtml(p, n + r.matches.length); }).join("") : "");
    box.querySelectorAll("[data-borrow]").forEach(function (b) {
      b.onclick = function () { var p = all[b.dataset.borrow]; sessionStorage.setItem("structure", p.format + ". " + p.borrow); location.hash = "write"; };
    });
  }
  function find() {
    view.innerHTML = '<form class="slip" id="f"><p class="typed">Find posts that took off</p><div class="field"><label for="n">Your field <small>(up to five topics, split by commas)</small></label><input id="n" required value="' + esc(settings.niche || "") + '"></div><div class="field"' + (guest ? " hidden" : "") + '><label style="font-weight:400"><input type="checkbox" id="d" style="width:auto"' + (settings.daily ? " checked" : "") + '> Search this for me every morning</label></div><button class="btn">Search the past week</button></form><div id="b"></div><div id="past"></div><div id="r" class="after"></div>';
    var box = $("r"), mine = run;
    $("d").onchange = function () { save({ daily: $("d").checked, niche: $("n").value }).then(status).catch(function (e) { say($("b"), e.message, true); }); };
    keep("find", ["n"]);
    var go = async function (input) { var r = await job("find", input, $("b"), $("f").querySelector(".btn")); if (r && mine === run) findHtml(r, box); };
    $("f").onsubmit = function (e) {
      e.preventDefault(); save({ niche: $("n").value, daily: $("d").checked }).then(status).catch(function () {});
      go({ niche: $("n").value });
    };
    if (pending("find")) go(null);
    api("jobs?kind=find").then(function (js) {
      if (mine !== run || !js.length) return;
      $("past").innerHTML = '<div class="field" style="max-width:420px;margin-top:24px"><label for="p">Earlier searches</label><select id="p">' + js.map(function (j) { return '<option value="' + j.id + '">' + esc(ago(j.created) + ": " + j.input.niche) + "</option>"; }).join("") + "</select></div>";
      var load = function () { api("jobs/" + $("p").value).then(function (j) { if (mine === run && j.result) findHtml(j.result, box); }); };
      $("p").onchange = load; load();
    }).catch(function () {});
  }

  // ---------- Write ----------
  function drafts(r, box) {
    box.innerHTML = r.drafts.map(function (d, n) {
      return '<section class="draft"><h2>' + esc(d.hook) + (n === r.best ? " (strongest)" : "") + "</h2><p>" + esc(d.save_reason) + '</p><div class="split"><div><label for="t' + n + '">Edit it here</label><textarea id="t' + n + '">' + esc(d.post) + '</textarea><p class="muted" id="n' + n + '" style="margin:6px 0 0"></p><div class="row" style="margin-top:12px"><button class="btn small" data-x="' + n + '">Open in X</button><button class="btn plain small" data-c="' + n + '">Copy</button><span id="s' + n + '" role="status"></span></div>' +
        (d.unbacked.length ? '<h3>Figures you did not supply</h3><ul class="flags">' + d.unbacked.map(function (u) { return "<li><q>" + esc(u) + "</q></li>"; }).join("") + "</ul>" : "") +
        '<h3>Picture</h3><canvas id="c' + n + '" role="img" aria-label="' + esc(d.image.title) + '"></canvas><button class="btn plain small" data-d="' + n + '" style="margin-top:10px">Download the picture</button></div><div id="g' + n + '"></div></div></section>';
    }).join("");
    r.drafts.forEach(function (d, n) {
      var t = $("t" + n), long = function () { return !settings.long && Checker.xLength(t.value) > Checker.FREE_LIMIT; }, grade = function () {
        var len = Checker.xLength(t.value);
        $("g" + n).innerHTML = Checker.render(Checker.analyze(t.value)); $("s" + n).textContent = "";
        $("n" + n).textContent = len + (settings.long ? " characters." : " of " + Checker.FREE_LIMIT + " characters." + (long() ? " Too long for a free X account: cut " + (len - Checker.FREE_LIMIT) + ", or choose Premium above." : ""));
        $("n" + n).className = long() ? "over" : "muted";
      };
      t.oninput = grade; grade();
      document.fonts.ready.then(function () { if ($("c" + n)) drawCard($("c" + n), d.image, settings.handle || ""); });
      var blank = function () { var b = t.value.match(/\[[^\]]+\]/); if (b) $("s" + n).textContent = "Fill in " + b[0] + " first."; return !!b; };
      box.querySelector('[data-x="' + n + '"]').onclick = function () { if (long()) $("s" + n).textContent = "Too long for a free X account. Trim it first."; else if (!blank()) window.open("https://x.com/intent/post?text=" + encodeURIComponent(t.value), "_blank", "noopener"); };
      box.querySelector('[data-c="' + n + '"]').onclick = function () { navigator.clipboard.writeText(t.value).then(function () { $("s" + n).textContent = "Copied."; }, function () { t.select(); $("s" + n).textContent = "Press Ctrl+C to copy."; }); };
      box.querySelector('[data-d="' + n + '"]').onclick = function () { $("c" + n).toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "post-picture.png"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }); };
    });
  }
  function write() {
    view.innerHTML = '<form class="slip" id="f"><p class="typed">Write a post</p><div class="field"><label for="i">Your idea</label><textarea id="i" required></textarea></div><div class="field"><label for="a">Who is it for?</label><input id="a" value="' + esc(settings.audience || "") + '"></div><div class="field"><label for="k">Facts and numbers you can stand behind <small>(anything else is left blank for you)</small></label><textarea id="k" style="min-height:90px"></textarea></div><div class="field"><label for="s">Structure to borrow <small>(optional)</small></label><input id="s" value="' + esc(sessionStorage.getItem("structure") || "") + '"></div><div class="field"><label for="l">Your X account</label><select id="l"><option value="">Free (posts up to 280 characters)</option><option value="1">Premium (longer posts)</option></select></div><div class="field"><label for="h">Your X handle, for the picture</label><input id="h" value="' + esc(settings.handle || "") + '"></div><button class="btn">Write three drafts</button></form><div id="b"></div><div id="past"></div><div id="r" class="after"></div>';
    var mine = run;
    $("l").value = settings.long ? "1" : "";
    keep("write", ["i", "a", "k", "h", "s", "l"]);
    if (sessionStorage.getItem("structure")) $("s").value = sessionStorage.getItem("structure");
    var go = async function (input) {
      var r = await job("write", input, $("b"), $("f").querySelector(".btn"));
      if (r && mine === run) { drafts(r, $("r")); $("r").scrollIntoView(); }
    };
    $("f").onsubmit = function (e) {
      e.preventDefault(); settings.handle = $("h").value.trim(); settings.audience = $("a").value; settings.long = $("l").value === "1";
      save({ handle: settings.handle, audience: settings.audience, long: settings.long }).catch(function () {});
      sessionStorage.removeItem("structure");
      go({ idea: $("i").value, audience: $("a").value, facts: $("k").value, structure: $("s").value, long: settings.long });
    };
    $("l").onchange = function () { settings.long = $("l").value === "1"; save({ long: settings.long }).catch(function () {}); document.querySelectorAll(".draft textarea").forEach(function (t) { t.oninput(); }); };
    if (pending("write")) go(null);
    api("jobs?kind=write").then(function (js) {
      if (mine !== run || !js.length) return;
      $("past").innerHTML = '<div class="field" style="max-width:420px;margin-top:24px"><label for="p">Earlier drafts</label><select id="p"><option value="">Choose one</option>' + js.map(function (j) { return '<option value="' + j.id + '">' + esc(ago(j.created) + ": " + j.input.idea.slice(0, 60)) + "</option>"; }).join("") + "</select></div>";
      $("p").onchange = function () { if ($("p").value) api("jobs/" + $("p").value).then(function (j) { if (mine === run) drafts(j.result, $("r")); }); };
    }).catch(function () {});
  }

  // ---------- Profile ----------
  function profile() {
    view.innerHTML = '<form class="slip" id="f"><p class="typed">See your profile as a stranger does</p><div class="field"><label for="h">X handle</label><input id="h" required value="' + esc(settings.handle || "") + '"></div><button class="btn">Review my profile</button></form><div id="b"></div><div id="r" style="margin-top:28px"></div>';
    var mine = run;
    keep("profile", ["h"]);
    var go = async function (input) {
      var r = await job("profile", input, $("b"), $("f").querySelector(".btn"));
      if (r && mine === run) $("r").innerHTML = "<h2>What a stranger sees</h2><p>" + esc(r.about) + "</p><h3>Who should follow</h3><p>" + esc(r.follow_if) + "</p><h3>What is confusing</h3><p>" + esc(r.confusing) + "</p><h3>Fix these first</h3><ol>" + r.fixes.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + '</ol><div class="pair"><div><b>Bio now</b>' + esc(r.old_bio || (r.bio_known ? "Empty" : "Could not be read")) + "</div><div><b>Suggested bio</b>" + esc(r.bio) + "</div></div><h3>Pin this</h3><p>" + esc(r.pin) + '</p><p class="muted">Based on @' + esc(r.handle) + ", " + fmt(r.followers) + " followers, and " + r.read + " recent posts the account wrote itself. The profile picture and banner were not looked at.</p>";
    };
    // Caught here so a typing slip does not use up one of the day's tries.
    $("f").onsubmit = function (e) {
      e.preventDefault(); var h = $("h").value.trim();
      if (!/^(\S*(x|twitter)\.com\/)?@?\w{1,15}([\/?]\S*)?$/i.test(h)) return say($("b"), "Type an X handle, such as @yourname.", true);
      go({ handle: h });
    };
    if (pending("profile")) go(null);
  }

  // ---------- Track ----------
  function track() {
    view.innerHTML = '<form class="slip" id="f"><p class="typed">Track a post</p><div class="field"><label for="u">Link to the post on X</label><input id="u" type="url" required placeholder="https://x.com/you/status/..."></div><button class="btn">Start tracking</button></form><div id="b"></div><div id="r"></div>';
    var mine = run;
    async function list() {
      var ps = await api("posts"); if (mine !== run) return;
      $("r").innerHTML = ps.length ? ps.map(function (p) {
        var l = p.snaps[p.snaps.length - 1] || {}, first = p.snaps[0] || {}, gain = l.followers != null && first.followers != null ? l.followers - first.followers : null;
        return '<article class="post"><p class="nums">' + fmt(l.views) + " views, " + fmt(l.bookmarks) + " bookmarks, " + fmt(l.likes) + " likes, " + fmt(l.replies) + " replies</p><pre>" + esc((p.text || "").slice(0, 240)) + "</pre>" + (gain !== null ? "<p>Followers since tracking began: " + (gain >= 0 ? "+" : "") + fmt(gain) + " (from everything, not only this post)</p>" : "") +
          '<details><summary>Every reading</summary><div class="scroll"><table><thead><tr><th>When</th><th class=n>Views</th><th class=n>Bookmarks</th><th class=n>Likes</th><th class=n>Replies</th><th class=n>Followers</th></tr></thead><tbody>' + p.snaps.map(function (s) { return "<tr><td style=white-space:nowrap>" + ago(s.ts) + "</td><td class=n>" + fmt(s.views) + "</td><td class=n>" + fmt(s.bookmarks) + "</td><td class=n>" + fmt(s.likes) + "</td><td class=n>" + fmt(s.replies) + "</td><td class=n>" + fmt(s.followers) + "</td></tr>"; }).join("") + '</tbody></table></div></details><div class="row" style="margin-top:14px"><a href="' + esc(p.url) + '" target="_blank" rel="noopener">See it on X</a><button class="btn plain small" data-u="' + esc(p.url) + '">Stop tracking</button></div></article>';
      }).join("") : "<p class=muted style='margin-top:24px'>No posts yet. After you publish one, paste its link above. It is measured every hour for three days, then every six hours until two weeks are up.</p>";
      $("r").querySelectorAll("[data-u]").forEach(function (b) { b.onclick = function () { api("posts", "DELETE", { url: b.dataset.u }).then(list); }; });
    }
    $("f").onsubmit = async function (e) { e.preventDefault(); if (await job("track", { url: $("u").value }, $("b"), e.submitter)) { $("u").value = ""; list(); } };
    list().catch(function (e) { say($("b"), e.message, true); });
  }

  var pages = { find: find, write: write, profile: profile, track: track };
  function route() {
    var k = location.hash.slice(1); if (!pages[k] || (guest && k === "track")) k = "find";
    run++;
    document.querySelectorAll(".tabs a").forEach(function (a) { if (a.hash === "#" + k) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    pages[k]();
  }
  async function start() {
    try {
      var st = await api("status"); guest = st.guest; settings = st.settings;
      if (guest) try { settings = JSON.parse(localStorage.getItem("pws_settings")) || {}; } catch (e) {}
    } catch (e) { if ($("lock").hidden) { $("app").hidden = false; say(view, e.message || "Could not reach the app.", true); } return; }
    $("lock").hidden = true; $("app").hidden = false;
    document.querySelector(".tabs a[href='#track']").hidden = guest; $("guestnote").hidden = !guest;
    status(); route();
  }
  window.addEventListener("hashchange", function () { if (!$("app").hidden) route(); });
  setInterval(function () { if (!$("app").hidden && !document.hidden) status(); }, 30000);
  $("havekey").onclick = function () { lock(""); $("key").focus(); };
  start();
})();
