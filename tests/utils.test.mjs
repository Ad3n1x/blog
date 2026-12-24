/**
 * Zero-dependency tests for the pure helpers in assets/js/utils.js.
 * Run with: npm test   (or: node tests/utils.test.mjs)
 */
import assert from "node:assert/strict";
import {
  escapeHtml,
  excerpt,
  formatDate,
  isPublished,
  paragraphsHtml,
  passwordStrength,
  readingMinutes,
  sortPosts,
  wordCount,
} from "../assets/js/utils.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// Regression test for the shipped bug: the old minified code split on
// /\\s+/ (a literal backslash + "s"), so every story read as 1 minute.
test("readingMinutes counts real words across whitespace", () => {
  const words440 = Array.from({ length: 440 }, () => "word").join(" ");
  assert.equal(wordCount(words440), 440);
  assert.equal(readingMinutes(words440), 2);
  assert.equal(readingMinutes("one\n\ttwo   three"), 1);
  assert.equal(wordCount("  spaced   out\nwords "), 3);
  assert.equal(readingMinutes(""), 1);
});

test("escapeHtml neutralises markup and quotes", () => {
  assert.equal(
    escapeHtml(`<script>alert("x")</script>`),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
  );
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
});

test("excerpt doesn't cut mid-word and only ellipsises when trimmed", () => {
  const long = "alpha beta gamma delta epsilon zeta eta theta";
  const out = excerpt(long, 22);
  assert.ok(out.endsWith("…"));
  assert.equal(out, "alpha beta gamma…"); // cut at a word boundary
  assert.ok(out.length <= 23);
  assert.equal(excerpt("short text", 100), "short text");
  assert.equal(excerpt("a\n\nb   c", 100), "a b c");
});

test("isPublished honours both the new and legacy flags", () => {
  assert.equal(isPublished({ published: true, isPublish: true }), true);
  assert.equal(isPublished({ published: false, isPublish: false }), false);
  assert.equal(isPublished({ isPublish: false }), false);
  assert.equal(isPublished({ isPublish: true }), true);
  assert.equal(isPublished({ published: false }), false);
  assert.equal(isPublished({}), true); // legacy doc with no flags stays public
  assert.equal(isPublished(null), false);
});

test("paragraphsHtml escapes content and wraps paragraphs", () => {
  const html = paragraphsHtml("Hello <b>world</b>\nsecond line\n\nNew para");
  assert.equal(
    html,
    "<p>Hello &lt;b&gt;world&lt;/b&gt;<br>second line</p>\n<p>New para</p>",
  );
  assert.equal(paragraphsHtml("   "), "");
});

test("sortPosts orders newest/oldest/title/quickest with new arrays", () => {
  const posts = [
    { id: "b", title: "Beta", content: "word ".repeat(300), createdAt: { seconds: 200 } },
    { id: "a", title: "Alpha", content: "word ".repeat(500), createdAt: { seconds: 300 } },
    { id: "c", title: "Gamma", content: "one", createdAt: { seconds: 100 } },
  ];
  assert.deepEqual(sortPosts(posts, "newest").map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(sortPosts(posts, "oldest").map((p) => p.id), ["c", "b", "a"]);
  assert.deepEqual(sortPosts(posts, "title").map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(sortPosts(posts, "quickest").map((p) => p.id), ["c", "b", "a"]); // 1, 2 and 3 minute reads
  assert.equal(posts[0].id, "b"); // input untouched
});

test("formatDate understands Firestore timestamps and falls back cleanly", () => {
  assert.equal(formatDate({ seconds: 0 }), "1 January 1970");
  assert.equal(formatDate(null), "Community story");
  assert.equal(formatDate("not a date"), "Community story");
});

test("passwordStrength climbs with length and variety", () => {
  assert.equal(passwordStrength("abc").score, 0);
  assert.ok(passwordStrength("abcdefghijkl").score >= 2);
  assert.equal(passwordStrength("Abcdefgh1!xYz").score, 4);
});

console.log(`\nAll ${passed} tests passed.`);
