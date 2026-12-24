# FIELDNOTES

A small, fast, no-build blog: static HTML/CSS/JS on **Vercel**, with
**Firebase Authentication** (email + password) and **Cloud Firestore**.

Live site: <https://blog-38w7.vercel.app/>

> *Ideas worth staying for* — less noise, more substance.

---

## Pages

| File | What it is |
|---|---|
| `index.html` | The reading room — published stories, search, category filters, sorting, hero stats, a featured latest story. Search/filter/sort state lives in the URL (`?q=&category=&sort=`) so views are shareable and survive the back button. |
| `full.html` | One story (`?id=…`; legacy `?index=…` links still work). Reading progress, like button, copy-link / Web Share, related stories, per-story SEO + JSON-LD. Drafts render as “Not published yet”. |
| `create.html` | Sign in, with show/hide password and a working **Forgot password?** reset flow. Already signed in → straight to the desk. |
| `auth.html` | Create account (name, email, password only — see Security). Password-strength guidance while typing. |
| `addblog.html` | The writer's desk. Auth-gated composer with autosave-to-browser, word/reading-time counters, optional cover image with preview, publish-or-draft toggle. |
| `singleblog.html` | Legacy shim. Permanently redirects to `full.html`, preserving the query string. (It used to read the wrong Firestore collection and inject unsanitised HTML; that code is gone.) |
| `404.html` | Branded not-found page (Vercel serves it automatically). |

## Project structure

```
index.html  full.html  create.html  auth.html  addblog.html  singleblog.html  404.html
assets/
  css/site.css            one shared design system for every page
  js/utils.js             pure helpers (escape, excerpt, dates, sorting…) — unit-tested
  js/firebase.js          Firebase init + all Firestore data access
  js/site.js              tiny shared behaviours (year, password toggles, analytics)
  js/index-page.js        reading-room logic
  js/story-page.js        story view logic
  js/signin-page.js  signup-page.js  composer-page.js
  favicon.svg  icon-180.png  og-cover.png  site.webmanifest
tests/utils.test.mjs      zero-dependency tests:  npm test
robots.txt  sitemap.xml   vercel.json (security/cache headers)
firestore.rules  firebase.json
```

There is **no build step and no `node_modules`**. Module scripts import
the Firebase SDK from the gstatic CDN (pinned to `12.12.1` everywhere).

## Run it locally

Any static server works — ES modules don't run from `file://`:

```bash
npm run serve          # python3 http.server on 0.0.0.0:5504
# or use VS Code Live Server (port preset in .vscode/settings.json)
```

Then open <http://localhost:5504>.

## Deploy

- **Vercel:** import the repo; framework preset *Other*, no build
  command, output = repo root. `vercel.json` adds security headers
  (see below). Note `/_vercel/insights` (Web Analytics) only exists
  on Vercel deploys — `site.js` only injects it off-localhost.
- **Firebase:** `firebase deploy --only firestore:rules` deploys
  `firestore.rules` (or paste it in Console → Firestore → Rules).
  **Test in the Rules Simulator / emulator first** — see Security.

If you move to a custom domain, update `SITE_URL` in
`assets/js/utils.js` and the absolute canonical/OG URLs in
`index.html`, `full.html`, `robots.txt` and `sitemap.xml`.

## Data model

### `blogfulldescription/{postId}` — stories

| Field | Type | Notes |
|---|---|---|
| `title` | string ≤140 | shown in cards, `<title>`, JSON-LD headline |
| `content` | string | plain text; blank lines = new paragraphs |
| `author` | string | display name (prefilled from the account) |
| `authorUid` | string | Auth UID of the writer — rules use it for edit/delete ownership |
| `category` | string | Technology · Life · Ideas · Education · Culture · General |
| `image` | string (may be `""`) | direct https cover URL; blank ⇒ gradient cover |
| `likes` | number | starts at `0`; incremented atomically (`increment()`) |
| `published` + `isPublish` | bool | both written together for backward compat; `false` in either = draft |
| `createdAt` / `updatedAt` | timestamp | `serverTimestamp()` — never the browser clock |

Legacy documents may miss `authorUid`, flags, or `createdAt`. Readers
tolerate all three: no-flag posts stay public (their historical
behaviour), undated posts sort last, and the home page reads the
collection unconstrained and filters/sorts client-side so no legacy
post silently vanishes. The story page, by contrast, fetches **one**
document by ID — the old version downloaded the entire collection
to find a single story.

### `users/{uid}` — profiles

`{ fullname, email, createdAt, updatedAt }` — one document per
account, keyed by Auth UID, written with `setDoc`. Nothing else.
See Security for why that list is so short.

## Security

### ⚠️ Action required: old plaintext passwords

Earlier versions of `auth.html` **wrote each user's plaintext password
(and postal address) into Firestore** `users` documents. The new code
never does this — but any such fields created previously still exist
in the database until removed. In the Firebase Console
(Firestore → `users`, plus any older random-ID docs in that
collection): **delete the `password` field from every document**
(and `address` too, if you don't need it), then review who could read
them under your current rules. Treat any password that was ever
stored there as compromised and have those users reset it via
“Forgot password?” on the sign-in page.

### How auth works now

- Firebase Authentication is the only password store. Passwords are
  never sent to Firestore, `localStorage`, or analytics.
- Sign-up: `createUserWithEmailAndPassword` → `updateProfile(displayName)`
  → `setDoc(users/{uid}, {fullname, email, timestamps})`.
- The Firebase web config (`apiKey`, …) is **public by design** — it
  ships in every browser. Security comes from Firestore rules, not
  from hiding it. Never put real secrets (Admin SDK keys, etc.) in
  client code or Firestore documents clients can read.

### `firestore.rules` (template — test before deploying)

- **Posts:** public `get` of published stories only; signed-in
  authors can create well-formed posts they own (`authorUid` must
  match, `likes` must start at 0, field whitelist rejects extras —
  including any attempt to add a `password` field). Updates: either a
  like (only `likes`, by exactly ±1) or the owner editing their post
  without transferring ownership. Delete: owner only.
- **Profiles:** owner-only `get`; create allows exactly
  `{fullname, email, createdAt, updatedAt}`; no listing, no delete.
- **Known limitation:** home listing is `allow list: if true` because
  the current home query is unconstrained (legacy compatibility).
  Draft documents are therefore API-readable even though the UI hides
  them. Once legacy posts are backfilled with `published`/`authorUid`,
  switch the home query to `where("published","==",true)` +
  `orderBy("createdAt","desc")` + `limit(...)`, tighten the rule to
  published-only, and re-test in the simulator.
- Recommended follow-ups: Firebase **App Check**, email verification
  for authors, and emulator tests (`@firebase/rules-unit-testing`)
  in CI for every rules change.

### HTTP headers (`vercel.json`)

`nosniff`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`,
`Permissions-Policy` (no camera/mic/location/payment), plus a
**report-only** CSP tuned for Firebase (`script-src` gstatic,
`connect-src` googleapis/firebaseio…). Report-only never blocks
anything; check the browser console for violations in production,
then rename it to `Content-Security-Policy` to enforce. Static
`/assets/*` gets a 1-hour cache with stale-while-revalidate
(filenames are unhashed, so no long/immutable caching).

### Output safety

All story fields are rendered through `escapeHtml()` (see
`utils.js`), and images carry `referrerpolicy="no-referrer"`.
There are no inline event handlers, no `alert()`, and no
`innerHTML` interpolation of raw user data anywhere.

## Accessibility & performance notes

Researched against WCAG 2.2 AA and web.dev's Core Web Vitals guidance
(LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 at the 75th percentile):

- Skip link, landmarks, labelled controls, `aria-live` result counts
  and form messages, visible `:focus-visible` rings, ≥40px targets,
  `prefers-reduced-motion` support, print stylesheet for stories.
- System font stack (the old CSS named Inter but never loaded it —
  now the code is honest and there's zero font-download cost/CLS).
- Images have explicit `width`/`height` (reserves space, protects
  CLS); the featured/hero image is `eager` + `fetchpriority="high"`,
  everything below the fold is lazy. External cover images use
  `loading=lazy decoding=async referrerpolicy=no-referrer`.
- Story page: one-document fetch; related stories load *after* the
  article paints; the progress bar is rAF-throttled (INP hygiene).
- One shared, cacheable stylesheet/script set replaces five
  copy-pasted inline `<style>`/config blocks.

## What changed in this overhaul (and why)

| Before | Now |
|---|---|
| `auth.html`: Bootstrap, light theme, **plaintext password + address saved to Firestore**, `alert()` UX, broken error check (`error.message.includes`) | FIELDNOTES design; password only in Firebase Auth; profile at `users/{uid}` with 4 fields; errors matched on `error.code`; inline messages; strength meter; redirects into the desk |
| `singleblog.html`: read collection **`marchblog`** (posts are in `blogfulldescription`), raw `${}` HTML injection (XSS), `alert()` | Redirect shim to `full.html` preserving `?id=`; no Firebase, no injection surface |
| Reading time split on `/\\s+/` — a literal backslash — so **every story showed “1 min read”** | Correct `/\s+/`; regression-tested |
| Drafts (`isPublish=false`) appeared on the home page and story URLs worked | Published-only everywhere client-side; drafts show “Not published yet” |
| Story page downloaded the **entire collection** to show one post; duplicate-title check did the same | Single `getDoc`; targeted `where(title==)` query; related via `where(category==)` |
| Minified one-line files, config + CSS duplicated ×6 | Formatted modules: `utils.js`, `firebase.js`, page scripts, one `site.css` |
| Fake “starting likes” input; author retyped per post; image URL forced; `new Date()` timestamps | Likes start at honest 0; author prefilled from profile; image optional + preview; `serverTimestamp()`; `authorUid` recorded |
| No favicon (404), no OG tags, no manifest, no 404 page, no `robots.txt` | `favicon.svg`, `icon-180.png`, `og-cover.png` (1200×630), web manifest, branded `404.html`, `robots.txt` + `sitemap.xml`, per-story OG/Twitter/JSON-LD |
| No password reset anywhere | “Forgot password?” sends a Firebase reset email |
| Search reset scroll/focus, unshareable; no sort; mid-word excerpts; boilerplate story intro | URL-synced `q/category/sort`, clear button, 4 sort orders, word-boundary excerpts, dek from the story's own opening |

## Checks

```bash
npm test        # unit tests for utils.js (incl. the reading-time regression)
npm run check   # node --check on every JS module
```

## Roadmap

1. Backfill legacy posts (`published`, `authorUid`, `createdAt`),
   then switch home listing + rules to server queries with
   `limit`/pagination and load-more; tighten `list` rule.
2. Enable Firebase App Check; consider email verification for authors.
3. True SEO for stories needs server rendering (SSG/SSR) — today
   story content is client-fetched, so JS-capable crawlers and
   link unfurlers that run scripts see the per-story title/meta
   updates, but static crawlers see the shell. A build step that
   injects each story into `full.html` (or a migration to a static
   generator) would fix that and let `sitemap.xml` list every story.
4. RSS feed (`rss.xml`) generated alongside the sitemap.
5. Image uploads via Firebase Storage instead of pasted URLs.
