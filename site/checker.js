/* Post checker. Runs in the browser and in Node. No network, nothing stored.
   It grades the writing against a fixed rubric. It does not predict views. */
(function (root) {
  "use strict";
  var IMPERATIVE = "add ask avoid begin block book bring build buy call change check choose clear click compare copy count cut delete do download draft drop end find finish fix follow get give go grab hold keep learn leave list look make mark measure move name open paste pick plan pull put read remove replace reply reuse run save say schedule search send set show sort start stop swap take tell test track treat try turn type use wait walk watch write".split(" ");
  function count(t, re) { return (t.match(re) || []).length; }
  function lines(t) { return t.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean); }
  function bare(l) { return l.replace(/^([-*•→➜✅✔❌☐▪◦>]+|\d{1,2}[.)\/:]|[a-z][.)])\s*/i, ""); }
  function isItem(l) { return /^([-*•→➜✅✔❌☐▪◦]\s*\S|\d{1,2}\s*[.)\/:]\s*\S|step \d)/i.test(l); }
  function isVerb(s) { return IMPERATIVE.indexOf((s.trim().split(/[\s,.:;!?]+/)[0] || "").toLowerCase()) > -1; }
  // "Gutters: look for grit" is an instruction too, so the words after a short label count.
  function startsWithVerb(l) { var b = bare(l), m = b.match(/^[^:]{1,30}:\s+(.+)$/); return isVerb(b) || (!!m && isVerb(m[1])); }
  // A list item has to say something: at least two real words.
  function isRealItem(l) { return isItem(l) && (bare(l).match(/\p{L}{3,}/gu) || []).length >= 2; }
  // Length the way X counts it: a link is 23, and emoji and most non-Latin letters are 2.
  function xLength(t) {
    return Array.from(String(t || "").trim().normalize("NFC").replace(/https?:\/\/\S+/g, "x".repeat(23))).reduce(function (n, ch) {
      var c = ch.codePointAt(0);
      return n + (c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2);
    }, 0);
  }
  function hasNumber(t) { return /\d/.test(t); }

  function analyze(raw) {
    var text = String(raw || "").trim();
    var ls = lines(text), checks = [], flags = [];
    if (!ls.length) return { score: 0, label: "Nothing to check yet", checks: [], flags: [], empty: true };
    var top = ls.slice(0, 3).join(" ");
    var you = count(top, /\b(you|your|you're|you've|yours|yourself)\b/gi);
    var me = count(top, /\b(i|i'm|i've|i'd|i'll|my|me|mine|we|we're|our|us)\b/gi);
    var verbTop = ls.slice(0, 3).filter(startsWithVerb).length;
    function add(id, name, got, max, good, part, bad) {
      var state = got >= max ? "yes" : got > 0 ? "partly" : "no";
      checks.push({ id: id, name: name, points: got, max: max, state: state, note: state === "yes" ? good : state === "partly" ? part : bad });
    }
    var readerScore = me > you ? 0 : (you > 0 || verbTop > 0) ? 20 : 8;
    add("reader", "Opens on the reader", readerScore, 20,
      "The first three lines talk to the reader.",
      "The first three lines are neutral. Say who this helps.",
      "The first three lines are about you (" + me + " mention" + (me === 1 ? "" : "s") + " of I, my or we). Turn them toward the reader.");

    var first = ls[0];
    var reason = hasNumber(first) || /\?$/.test(first) || /\b(stop|instead|most people|why|how to|without|before you|mistake|wrong|never|nobody|costs?|not|isn't|before|instead of)\b/i.test(first);
    var stopScore = (reason ? 10 : 0) + (first.length <= 120 ? 5 : 0);
    if (!reason) stopScore = first.length <= 120 ? 4 : 0;
    add("stop", "First line gives a reason to stop", stopScore, 15,
      "Short, and it offers a number, a question or a contrast.",
      reason ? "Good idea, but the line runs " + first.length + " characters. Aim for 120." : "It is short, but nothing in it makes a stranger curious.",
      "Long and without a number, a question or a contrast.");

    var items = ls.filter(isRealItem).length;
    var block = /```|\b(template|checklist|script|prompt):/i.test(text);
    var tab = ls.filter(function (l) { return /\s\|\s|\svs\.?\s/i.test(l); }).length;
    var keep = items >= 3 || block || tab >= 3 ? 25 : items + tab >= 1 ? 10 : 0;
    add("keep", "Has something to keep", keep, 25,
      "There are steps, a list or a template worth coming back to.",
      "There is the start of a list. Three or more items make it worth keeping.",
      "No steps, list, table or template. A reader has nothing to come back for.");

    var nums = count(ls.map(bare).join("\n"), /(\$|£|€)?\d[\d,.]*\s?(%|x|k|m|min(utes?)?|hours?|days?|weeks?|steps?)?/gi);
    add("specific", "Specific", nums >= 3 ? 15 : nums > 0 ? 8 : 0, 15,
      "Real amounts, times or counts.", "One or two specifics. Add a time, a price or a count.", "No numbers at all. It could be about anything.");

    var verbs = ls.filter(startsWithVerb).length;
    add("use", "Usable today", verbs >= 3 ? 10 : verbs > 0 ? 5 : 0, 10,
      "Several lines tell the reader what to do.", "Only " + verbs + (verbs === 1 ? " line tells" : " lines tell") + " the reader what to do.", "No line starts with an action, such as check, write or call.");

    var longest = Math.max.apply(null, ls.map(function (l) { return l.length; }));
    add("read", "Easy to read on a phone", longest <= 220 && (ls.length > 1 || text.length < 200) ? 10 : longest <= 400 ? 5 : 0, 10,
      "Short lines with room around them.", "The longest block is " + longest + " characters. Break it up.", "One block runs " + longest + " characters. Most phones show that as a wall.");

    var bait = text.match(/\b(save this|bookmark this|must save|save it so|don'?t lose (this|it)|like if|rt if|comment ["“']?\w+["”']? (and|to)|follow (me )?for more)\b/i);
    add("bait", "Does not beg", bait ? 0 : 5, 5, "No begging for saves or likes.", "", "\"" + (bait ? bait[0] : "") + "\" asks for the save. Let the content earn it.");

    ls.forEach(function (l) {
      var why = null;
      if (/\b\d+(\.\d+)?x\b|\b\d+(\.\d+)?\s?%/i.test(l)) why = "A multiple or percentage. Can you show where it came from?";
      else if (/\b(guaranteed?|proven|scientifically|studies show|research shows|experts agree)\b/i.test(l)) why = "Claims proof. Name the proof or drop the word.";
      else if (/\b(everyone|nobody|no one|always|never fails|most people|the only way)\b/i.test(l)) why = "Claims something about everybody. Say what you have seen.";
      else if (/[$£€]\s?\d/.test(l)) why = "A money figure. Make sure it is real and yours to use.";
      if (why) flags.push({ line: l, why: why });
    });

    var score = checks.reduce(function (s, c) { return s + c.points; }, 0);
    return { score: score, label: score >= 80 ? "Worth saving" : score >= 55 ? "Useful, not yet worth keeping" : "Easy to scroll past", checks: checks, flags: flags, empty: false };
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function render(r) {
    if (r.empty) return '<p class="muted">Paste a post and the grade appears here.</p>';
    var word = { yes: "Yes", partly: "Partly", no: "No" };
    return '<div class="grade"><div class="ribbon" style="--len:' + r.score + '"><b>' + r.score + '</b><span>of 100</span></div><div class="gradebody"><h2>' + esc(r.label) + '</h2><ul class="checks">' +
      r.checks.map(function (c) { return '<li class="' + c.state + '"><b>' + word[c.state] + '</b><div><strong>' + esc(c.name) + '</strong><p>' + esc(c.note) + "</p></div></li>"; }).join("") + "</ul>" +
      (r.flags.length ? '<h3>Lines to back up before posting</h3><ul class="flags">' + r.flags.map(function (f) { return "<li><q>" + esc(f.line) + "</q><p>" + esc(f.why) + "</p></li>"; }).join("") + "</ul>" : "") + "</div></div>";
  }
  var api = { xLength: xLength, FREE_LIMIT: 280, analyze: analyze, render: render, esc: esc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Checker = api;
})(typeof self !== "undefined" ? self : this);
