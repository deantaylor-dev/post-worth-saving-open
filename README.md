# Post Worth Saving

Grade a post before you publish it, find posts that took off in your field, and get three drafts with a picture for each one. It never posts to X for you.

**Just want to use it?** You don't need any of this code: https://postworthsaving.pages.dev/app

The steps below are for running your own copy. Plan on about an hour. An AI coding tool can walk you through it.

## What it costs

- **Cloudflare** hosts the site. The free plan should be enough to start.
- **Anthropic (Claude)** charges for each search, set of drafts and profile review.
- **Firecrawl** charges credits. Each search uses about 60.

Set a spending limit at Anthropic and Firecrawl before you share your link.

## What you need

- A [Cloudflare account](https://dash.cloudflare.com)
- An [Anthropic API key](https://platform.claude.com)
- A [Firecrawl API key](https://firecrawl.dev), with Alexandria turned on for your team
- [Node.js](https://nodejs.org) 22 or newer, and [Python](https://python.org) 3.11 or newer
- A computer you can leave on. The app does its work there.

## Set it up

Click the green **Code** button, choose **Download ZIP**, and unzip it. Open a terminal inside the folder. Pick a project name nobody else has and use it wherever you see `MY-NAME`. On a Mac, type `python3` where you see `python`.

1. Install the one add-on: `python -m pip install -r requirements.txt`
2. Sign in to Cloudflare: `npx wrangler login`
3. Make the site and its database:
   ```
   npx wrangler pages project create MY-NAME --production-branch main
   npx wrangler d1 create MY-NAME
   ```
   Copy the database ID it shows you. If it offers to add the database to a settings file, say no. If your site address is not `MY-NAME.pages.dev`, pick another name.
4. Answer a few questions: `python setup.py`
5. Set up the database: `npx wrangler d1 execute MY-NAME --remote --yes --file schema.sql`
6. Publish:
   ```
   python build.py
   npx wrangler pages deploy --project-name MY-NAME --branch main
   ```
7. Start the worker and leave the window open: `python worker/worker.py`
8. Open `https://MY-NAME.pages.dev/app`, tap **I have a key**, and paste the `PWS_ACCESS_KEY` from your `keys.env` file.

## Keep it safe

- **Never share or upload `keys.env`.** Anyone who has it can spend your money.
- Anyone with your link gets 5 tries a day, 25 a day for everybody together. To change that, edit the `GUEST` line in `functions/api/[[path]].js` and publish again.
- Read the privacy page on your site and make sure it is true for your business.

## If something goes wrong

- **"The computer that does the work is offline":** start the worker (step 7).
- **"Out of credits":** add credits at Firecrawl.
- **Anything else:** paste the last lines of `worker/worker.log` into your AI tool.

The site asks search engines not to list it. To be found, remove the `noindex` lines in `build.py` and `site/_headers`.

## Tests

After `setup.py` and `build.py`, run `node --test tests/site.test.mjs` and `python -m unittest discover -s tests`.

## Credit and license

The method comes from April Wang's article on X, "How to Write Posts People Can't Afford to Scroll Past" ([@April_Wangtong](https://x.com/April_Wangtong)). This app is not connected with April Wang or X.

Made by Practical Business AI, LLC. [MIT license](LICENSE): use it, change it or sell it, and keep the copyright notice.
