"""Writes the public pages into site/ from one shared frame. Run: python build.py"""
import html
import json
from pathlib import Path

SITE = Path(__file__).parent / "site"
CONFIG = json.loads((Path(__file__).parent / "site_config.json").read_text(encoding="utf-8"))
SITE_URL, OWNER, CONTACT = CONFIG["url"], html.escape(CONFIG["owner"]), html.escape(CONFIG["contact"])
NAV = [("check.html", "Check a post"), ("method.html", "How it works"), ("evidence.html", "What gets reach"), ("app.html", "Open the app")]


SHARE = """<script>document.getElementById('share').onclick=function(){var b=this,u=location.origin+location.pathname;navigator.clipboard.writeText(u).then(function(){b.textContent='Link copied'},function(){b.textContent=u})}</script>"""


def page(name, title, desc, body, scripts=""):
    nav = "".join(f'<a href="{h}"{" aria-current=page" if h == name else ""}>{t}</a>' for h, t in NAV)
    cls = "home-page" if name == "index.html" else "page"
    (SITE / name).write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><meta name="description" content="{desc}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="Post Worth Saving"><meta property="og:title" content="{title.split(' | ')[0]}"><meta property="og:description" content="{desc}"><meta property="og:url" content="{SITE_URL}/{'' if name == 'index.html' else name}">
<link rel="icon" href="icon.svg"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&family=Libre+Franklin:wght@400;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css"></head><body class="{cls}">
<header class="top"><div class="wrap"><a class="brand" href="index.html"><i></i>Post Worth Saving</a><nav aria-label="Main">{nav}</nav></div></header>
<main><div class="wrap">{body}</div></main>
<footer><div class="wrap"><span>Run by {OWNER}. Built on Post Worth Saving by Practical Business AI, LLC.</span><button type="button" id="share">Copy link to share</button><a href="privacy.html">What this site records</a></div></footer>
{SHARE}{scripts}</body></html>
""", encoding="utf-8", newline="\n")


page("index.html", "Post Worth Saving: check a post before you publish it", "Paste a post and see whether a stranger would keep it.", """
<div class="home"><div><h1>Would a stranger save your post?</h1>
<p class="lead">Paste it here before you publish. You get a grade, the lines to fix, and any claim you should be ready to back up.</p>
<p class="muted">The check runs on your own device. Your words are not sent anywhere.</p></div>
<form class="slip" id="quick"><p class="typed">Your post</p>
<div class="field"><label for="t">Paste or type it</label><textarea id="t" required></textarea></div>
<button class="btn">Check my post</button></form></div>
<ul class="ways">
<li><a href="method.html"><strong>How it works</strong><span>Four steps from a plain idea to a post people come back for, with a worked example.</span></a></li>
<li><a href="evidence.html"><strong>What gets reach</strong><span>What X's own published ranking code counts, and what it leaves out.</span></a></li>
<li><a href="app.html"><strong>Open the app</strong><span>Find posts that took off in your field, draft your own and make the picture to go with it.</span></a></li></ul>""",
     """<script>document.getElementById('quick').addEventListener('submit',function(e){e.preventDefault();sessionStorage.setItem('post',document.getElementById('t').value);sessionStorage.setItem('show','1');location.href='check.html'})</script>""")

page("check.html", "Check a post | Post Worth Saving", "Grade a post on seven things a reader notices.", """
<h1>Check a post</h1><div class="split"><div class="slip"><p class="typed">Your post</p>
<div class="field"><label for="t">Paste or type it</label><textarea id="t" class="tall"></textarea><p class="muted" id="len" style="margin:6px 0 0"></p></div>
<p class="muted" style="margin:0">The grade updates as you type and stays on your device. It judges the writing. It cannot tell you how many views you will get.</p></div>
<div id="out" aria-live="polite"></div></div>""",
     """<script src="checker.js"></script><script>(function(){var t=document.getElementById('t'),o=document.getElementById('out');t.value=sessionStorage.getItem('post')||'';function go(){sessionStorage.setItem('post',t.value);var n=Checker.xLength(t.value);document.getElementById('len').textContent=n?n+' characters.'+(n>280?' A free X account allows 280.':''):'';o.innerHTML=Checker.render(Checker.analyze(t.value))}t.addEventListener('input',go);go();if(sessionStorage.getItem('show')){sessionStorage.removeItem('show');if(innerWidth<=820)document.fonts.ready.then(function(){o.scrollIntoView()})}})()</script>""")

page("method.html", "How it works | Post Worth Saving", "Four steps from a plain idea to a post people keep.", """
<h1>Four steps to a post worth keeping</h1><p class="lead">The app does the searching and drafting. You bring what you know, and you press Post.</p>
<div class="step"><h2>Find what worked</h2><div><p>Type your field. The app searches the past week on X and keeps posts that pass four tests: under 10,000 followers, over 10,000 views, at least 20 times more views than followers, and more bookmarks than likes.</p><p>A small account has no fame to lean on, so the post itself did more of the work. You borrow how it is built and fill it with your own ideas.</p></div></div>
<div class="step"><h2>Turn it into something to keep</h2><div><p>A reader saves steps, a comparison, a checklist or a template. Here is the same thought written both ways.</p>
<div class="pair"><div><b>Passes by</b>Roof inspections are so important. I see people skip them all the time and it drives me crazy.</div><div><b>Worth keeping</b>Hail last night? Check these 4 spots before you call anyone.

1. Gutters: look for loose grit
2. Metal vents: feel for dents
3. Window screens: look for tears
4. Ceilings: look for new stains</div></div></div></div>
<div class="step"><h2>Write the first three lines</h2><div><p>Those lines decide whether anybody reads the rest. Speak to the reader, and offer a useful result, a real number or an idea that goes against habit.</p><p>If a figure in the draft is not one you supplied, the app marks it. You check it or take it out.</p></div></div>
<div class="step"><h2>Help them remember you</h2><div><p>The app puts your handle on the picture and reads your profile the way a stranger would.</p></div></div>
<p><a class="btn" href="check.html">Check a post</a></p>""")

W = [("Someone copies the link", "20"), ("Reply", "5"), ("Reply, when you follow each other", "20"), ("Quote", "5"), ("Sent in a private message", "5"), ("Follow", "4"), ("Repost", "1"), ("Like", "0.708"), ("Opens the post", "0.274"), ("Opens the photo", "0.05"), ("Visits your profile", "0"), ("Bookmark", "Not listed"), ("Not interested", "&minus;55.72"), ("Mutes you", "&minus;58.8"), ("Reports the post", "&minus;234")]
rows = "".join(f"<tr><td>{a}</td><td class=n>{b}</td></tr>" for a, b in W)
page("evidence.html", "What gets reach on X | Post Worth Saving", "What X's published ranking code counts, checked December 9, 2026.", f"""
<h1>What gets reach on X</h1><p class="lead">Bookmarks are a fair sign that people found a post useful. They are not a lever you can pull.</p>
<div class="split"><div class="scroll"><table><thead><tr><th>What X predicts a viewer will do</th><th class=n>Weight</th></tr></thead><tbody>{rows}</tbody></table></div>
<div><h2>Reading the table</h2><p>X publishes the code that ranks its feed. These are the settings in the copy we read on December 9, 2026. X can run different settings from the ones it publishes, and it changes them often.</p>
<p>Each weight multiplies the chance that one particular viewer will act. It does not add up clicks, so twenty replies are not worth a hundred of anything.</p>
<h3>So why write for bookmarks?</h3><p>A post worth saving is usually worth reading slowly, sending to a friend and following for. Several of those do carry weight. Writing something useful is a sound habit even though the bookmark itself has no weight of its own.</p>
<h3>Why winners can fool you</h3><p>Looking only at posts that took off cannot show what caused it, because the ones that flopped are missing. When the app searches, it also counts the posts with more likes than bookmarks, so you can compare the two.</p>
<p><a href="https://github.com/xai-org/x-algorithm/blob/26cc435747ccf318aa57aba1aa4d0e2960405f91/home-mixer/params/param.rs">Read the code these came from</a></p></div></div>""")

page("app.html", "The app | Post Worth Saving", "Find posts that took off in your field, then write one of your own.", """
<h1>The app</h1><div id="lock" hidden><form class="slip" id="lockform" style="max-width:520px"><p class="typed">Private</p><div class="field"><label for="key">Access key</label><input id="key" type="password" autocomplete="current-password" required></div><button class="btn">Open</button><p id="lockmsg" role="alert"></p><p style="margin:0"><a href="app.html">Use it without a key</a></p></form></div>
<div id="app" hidden><p class="state" id="state" role="status"></p><p id="guestnote" class="muted" hidden>To make your results, what you type goes to our server. Saved results are deleted after 30 days. <a href="privacy.html">What we record</a>. <button type="button" id="havekey" class="link">I have a key</button></p><nav class="tabs" aria-label="App"><a href="#find">Find</a><a href="#write">Write</a><a href="#profile">Profile</a><a href="#track">Track</a></nav><div id="view"></div></div>""",
     '<script src="checker.js"></script><script src="card.js"></script><script src="app.js"></script>')

page("privacy.html", "What this site records | Post Worth Saving", "What Post Worth Saving records and why.", f"""
<h1>What this site records</h1>
<p><strong>The post checker:</strong> nothing you paste. It runs on your own device.</p>
<p><strong>The app:</strong> what you type goes to our server to make your results. Visitors' work is deleted after 30 days. To enforce the daily limit we keep a scrambled code made from your internet address with it.</p>
<p>Fonts load from Google, and the app uses Anthropic and Firecrawl to do its work. This site is run by {OWNER}. Questions: {CONTACT}.</p>""")

page("404.html", "Page not found | Post Worth Saving", "Page not found", '<h1>That page is not here</h1><p><a class="btn" href="/">Go to the front page</a></p>')
(SITE / "icon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#c92a2a" d="M8 2h16v28l-8-7-8 7z"/></svg>', encoding="utf-8")
(SITE / "robots.txt").write_text("User-agent: *\nAllow: /\n", encoding="utf-8")
(SITE / "_headers").write_text("/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex\n", encoding="utf-8")
print("built", sorted(p.name for p in SITE.glob("*.html")))
