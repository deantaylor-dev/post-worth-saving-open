import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "worker"))
import worker as w


def p(followers=1000, views=50000, likes=10, bookmarks=20):
    return {"followers": followers, "views": views, "likes": likes, "bookmarks": bookmarks}


class Rules(unittest.TestCase):
    def test_full_match(self):
        full, near = w.sort_out([p()])
        self.assertEqual((len(full), len(near)), (1, 0))

    def test_unknown_views_never_count_as_a_pass(self):
        full, near = w.sort_out([p(views=None)])
        self.assertEqual((full, near), ([], []))

    def test_one_miss_is_a_close_call_and_names_it(self):
        _, near = w.sort_out([p(likes=20, bookmarks=10)])
        self.assertEqual(near[0]["missed"], ["more bookmarks than likes"])

    def test_limits_are_strict(self):
        self.assertFalse(w.rules(p(views=10000))["views"])
        self.assertFalse(w.rules(p(followers=10000))["small"])
        self.assertFalse(w.rules(p(followers=2500, views=50000))["reach"])
        self.assertFalse(w.rules(p(likes=10, bookmarks=10))["saved"])

    def test_best_reach_first(self):
        full, _ = w.sort_out([p(followers=2000), p(followers=100)])
        self.assertEqual(full[0]["followers"], 100)

    def test_reality_counts_the_losers_too(self):
        r = w.reality([p(), p(views=500), p(likes=30, views=900), p(views=None), p(followers=99999)])
        self.assertEqual(r["saved"], {"posts": 2, "over10k": 1, "median": 25250})
        self.assertEqual(r["liked"], {"posts": 1, "over10k": 0, "median": 900})


class Text(unittest.TestCase):
    def test_unbacked_flags_only_new_figures(self):
        d = "1. Call 3 people\n2) Save 40% today\nIt took me 1,200 hours"
        self.assertEqual(w.unbacked(d, "I called 3 people, 1200 hours"), ["2) Save 40% today"])

    def test_step_references_are_not_figures(self):
        self.assertEqual(w.unbacked("If steps 2 to 6 look bad, call.\nStep 3: pay $900", ""), ["Step 3: pay $900"])

    def test_query(self):
        q = w.niche_query('solo founders, AI / "roofing"', dt.date(2026, 12, 9))
        self.assertEqual(q, '("solo founders" OR AI OR roofing) min_faves:20 -filter:replies lang:en since:2026-12-02')
        with self.assertRaises(w.JobError):
            w.niche_query(" , ", dt.date(2026, 12, 9))

    def test_links_and_handles(self):
        self.assertEqual(w.post_id("https://x.com/a/status/123?s=20"), "123")
        self.assertEqual(w.post_id("https://twitter.com/i/web/status/9"), "9")
        self.assertEqual(w.clean_handle("https://x.com/April_Wangtong?x=1"), "April_Wangtong")
        for bad in ("hello", "https://evil.com/status/1", ""):
            with self.assertRaises(w.JobError):
                w.post_id(bad)
        with self.assertRaises(w.JobError):
            w.clean_handle("not a handle")

    def test_profile_review_skips_reposts(self):
        posts = [{"text": "mine", "authorUsername": "Me"}, {"text": "RT @x: theirs", "authorUsername": "Me"}, {"text": "other", "authorUsername": "you"}]
        self.assertEqual([p["text"] for p in w.own(posts, "me")], ["mine"])

    def test_no_direct_contact_with_scraped_sites(self):
        """X data only ever arrives through Firecrawl, never from our own connection."""
        seen = []
        w.http, real = (lambda url, *a, **k: seen.append(url) or {"data": {"rawHtml": "{}"}}), w.http
        w.os.environ.setdefault("FIRECRAWL_API_KEY", "x")
        try:
            w.lookup("1"), w.public("/profile/a"), w.search("q")
        finally:
            w.http = real
        self.assertTrue(seen and all(u.startswith("https://api.firecrawl.dev/") for u in seen), seen)

    def test_find_items(self):
        self.assertEqual(w.find_items({"a": [{"b": {"items": [1], "nextCursor": "c"}}]})["items"], [1])
        self.assertIsNone(w.find_items({"items": 20}))


class Length(unittest.TestCase):
    def run_write(self, replies, **extra):
        asked, real = [], w.ask
        w.ask = lambda system, prompt, schema, effort="medium": asked.append(prompt) or {"best": 0, "drafts": [{"post": p} for p in replies.pop(0)]}
        try:
            return asked, w.do_write({"idea": "x", **extra})
        finally:
            w.ask = real

    def test_counts_like_x(self):
        self.assertEqual(w.x_length("see https://example.com/long/path"), 27)
        self.assertEqual(w.x_length("\U0001F525"), 2)

    def test_a_free_account_gets_short_drafts_with_one_retry(self):
        asked, d = self.run_write([["a" * 400] * 3, ["b" * 200] * 3])
        self.assertEqual((len(asked), d["drafts"][0]["post"]), (2, "b" * 200))
        self.assertIn("at most 270 characters", asked[0])

    def test_premium_is_left_alone(self):
        asked, _ = self.run_write([["a" * 900] * 3], long=True)
        self.assertEqual(len(asked), 1)
        self.assertNotIn("LENGTH", asked[0])


if __name__ == "__main__":
    unittest.main()
