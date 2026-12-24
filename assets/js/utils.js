/**
 * FIELDNOTES — pure presentation helpers.
 *
 * No DOM, no Firebase imports: everything here is deterministic string /
 * date logic so it can be unit-tested in Node (see tests/utils.test.mjs).
 */

/** Absolute production origin, used for canonical / Open Graph URLs. */
export const SITE_URL = "https://blog-38w7.vercel.app";

/** Escape a value for safe interpolation into HTML text or attributes. */
export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

/** Number of whitespace-separated words in a piece of text. */
export function wordCount(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/** Estimated reading time in whole minutes (200 wpm is the common blog rate). */
export function readingMinutes(text, wordsPerMinute = 220) {
  return Math.max(1, Math.ceil(wordCount(text) / wordsPerMinute));
}

/**
 * Trim text to roughly `max` characters without cutting a word in half,
 * appending an ellipsis only when something was actually removed.
 */
export function excerpt(text, max = 190) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  // Prefer the last word boundary, as long as it keeps at least half
  // the budget (guards against one very long next word).
  const end = lastSpace >= Math.floor(max * 0.5) ? lastSpace : cut.length;
  return `${cut.slice(0, end).trimEnd()}…`;
}

/**
 * Convert any stored date shape to a JS Date (or null):
 * Firestore Timestamp ({ seconds }), Timestamp with toDate(), Date,
 * epoch milliseconds, or an ISO string.
 */
export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === "function") return toDate(value.toDate());
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000);
  if (typeof value === "number") return new Date(value);
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/** Human-friendly date label, e.g. "18 May 2026". */
export function formatDate(value, fallback = "Community story") {
  const date = toDate(value);
  if (!date) return fallback;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** Sortable epoch-ms for a post, falling back to 0 for undated legacy posts. */
export function postTime(post) {
  const date = toDate(post?.createdAt);
  return date ? date.getTime() : 0;
}

/**
 * Is a post public?
 *
 * New posts always write both `published` and the legacy `isPublish`.
 * Older documents may only have one of them — or neither. A post is a
 * draft only when a flag that is present says so; legacy posts with no
 * flag keep the visibility they have always had.
 */
export function isPublished(post) {
  if (!post || typeof post !== "object") return false;
  if ("published" in post) return post.published === true || post.published === undefined;
  if ("isPublish" in post) return post.isPublish === true || post.isPublish === undefined;
  return true;
}

/** Return a new array of posts ordered by the requested key. */
export function sortPosts(posts, sort = "newest") {
  const list = [...posts];
  const byNewest = (a, b) =>
    postTime(b) - postTime(a) || String(b.id).localeCompare(String(a.id));
  switch (sort) {
    case "oldest":
      return list.sort(
        (a, b) => postTime(a) - postTime(b) || String(a.id).localeCompare(String(b.id)),
      );
    case "title":
      return list.sort((a, b) =>
        String(a.title || "").localeCompare(String(b.title || ""), "en", {
          sensitivity: "base",
        }),
      );
    case "quickest":
      return list.sort(
        (a, b) =>
          readingMinutes(a.content) - readingMinutes(b.content) || byNewest(a, b),
      );
    case "newest":
    default:
      return list.sort(byNewest);
  }
}

/**
 * Render plain-text story content as escaped HTML paragraphs.
 * Blank lines separate paragraphs; single line breaks become <br>.
 */
export function paragraphsHtml(text) {
  const blocks = String(text || "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (!blocks.length) return "";
  return blocks
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

/** One- or two-letter avatar monogram, e.g. "Ada Lovelace" -> "AL". */
export function initials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

/**
 * Rough password strength score (0–4) used only as inline guidance.
 * Firebase Authentication remains the actual enforcer (minimum 6 chars);
 * this never blocks submission on its own.
 */
export function passwordStrength(password) {
  const value = String(password || "");
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9\s]/.test(value)) score += 1;
  const label = ["Very weak", "Weak", "Fair", "Good", "Strong"][score];
  return { score, label };
}

/**
 * Turn a Firebase Auth error into a calm, specific message.
 * Matches on `error.code` (stable), never on the human-readable message.
 */
export function friendlyAuthError(error, context = "signin") {
  const code = error?.code || "";
  const shared = {
    "auth/invalid-email": "That email address doesn't look valid.",
    "auth/network-request-failed":
      "You're offline or the connection was interrupted. Please try again.",
    "auth/too-many-requests":
      "Too many attempts. Please wait a few minutes, then try again.",
    "auth/user-disabled": "This account has been disabled. Contact the site owner.",
    "auth/operation-not-allowed":
      "Email sign-in isn't enabled for this project yet.",
  };
  if (shared[code]) return shared[code];

  if (context === "signup") {
    const signup = {
      "auth/email-already-in-use":
        "An account with this email already exists. Try signing in instead.",
      "auth/weak-password": "That password is too weak — please use at least 6 characters.",
      "auth/invalid-password": "That password is too weak — please use at least 6 characters.",
    };
    if (signup[code]) return signup[code];
  }

  if (context === "reset") {
    const reset = {
      "auth/user-not-found":
        "If an account exists for that email, a reset link is on its way.",
    };
    if (reset[code]) return reset[code];
  }

  // Deliberately vague for credential errors so we don't reveal which
  // part was wrong (account-enumeration hygiene).
  if (
    ["auth/invalid-credential", "auth/user-not-found", "auth/wrong-password"].includes(code)
  ) {
    return "Email or password is incorrect.";
  }

  return "Something went wrong. Please try again in a moment.";
}
