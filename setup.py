"""Run this once. It makes your private keys and settings files.  python setup.py"""
import argparse
import getpass
import hashlib
import json
import secrets
import sys
from pathlib import Path

HERE = Path(__file__).parent
a = argparse.ArgumentParser()
for k in ("project", "database-id", "owner", "contact", "anthropic", "firecrawl"):
    a.add_argument("--" + k)
a = a.parse_args()


def ask(value, question, hidden=False):
    while not value:
        value = (getpass.getpass if hidden else input)(question + ": ").strip()
    if any(c in value for c in "\r\n"):
        sys.exit("That cannot contain a line break.")
    return value


if (HERE / "keys.env").exists():
    sys.exit("keys.env already exists. Delete it first if you really want new keys.")
project = ask(a.project, "Project name you chose in Cloudflare (example: my-post-checker)").lower()
if not all(c.isascii() and (c.isalnum() or c == "-") for c in project):
    sys.exit("Use only letters, numbers and dashes in the project name.")
database = ask(a.database_id, "Database ID that Cloudflare showed you")
if not all(c in "0123456789abcdef-" for c in database.lower()):
    sys.exit("That does not look like a database ID.")
owner = ask(a.owner, "Your name or business, shown at the bottom of the site")
contact = ask(a.contact, "Public contact email, shown on the privacy page")
anthropic = ask(a.anthropic, "Anthropic API key (it will not show as you type)", True)
firecrawl = ask(a.firecrawl, "Firecrawl API key (it will not show as you type)", True)
url = "https://" + project + ".pages.dev"
access, runner = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()
(HERE / "keys.env").write_text("ANTHROPIC_API_KEY=%s\nFIRECRAWL_API_KEY=%s\nPWS_RUNNER_KEY=%s\nPWS_ACCESS_KEY=%s\n" % (anthropic, firecrawl, runner, access), encoding="utf-8")
(HERE / "site_config.json").write_text(json.dumps({"url": url, "owner": owner, "contact": contact}, indent=1), encoding="utf-8")
(HERE / "wrangler.toml").write_text("""name = "%s"
compatibility_date = "2026-12-01"
pages_build_output_dir = "site"

[vars]
ACCESS_HASH = "%s"
RUNNER_HASH = "%s"

[[d1_databases]]
binding = "DB"
database_name = "%s"
database_id = "%s"
""" % (project, sha(access), sha(runner), project, database), encoding="utf-8")
print("\nDone. Your site will be at " + url)
print("Your private key to the app is the PWS_ACCESS_KEY line in keys.env. Never share keys.env.")
