/**
 * FIELDNOTES — single story view (full.html).
 *
 * Loads exactly one document by ID (the previous version downloaded
 * the whole collection to find it). The legacy ?index= parameter is
 * still honoured for old shared links. Drafts are never shown here.
 */
import {
  adjustLike,
  fetchPostById,
  fetchPostByLegacyIndex,
  fetchRelatedPosts,
} from "./firebase.js";
import {
  SITE_URL,
  escapeHtml,
  excerpt,
  formatDate,
  initials,
  isPublished,
  paragraphsHtml,
  readingMinutes,
  toDate,
} from "./utils.js";

const display = document.getElementById("story");
const params = new URLSearchParams(window.location.search);
const postId = params.get("id");
// Number(null) is 0 — only parse when the parameter is actually present,
// otherwise a bare visit would wrongly load legacy index 0.
const legacyIndex = params.has("index") ? Number(params.get("index")) : NaN;

function stateHtml(title, message) {
  return `<div class="state-page">
    <div class="eyebrow">FIELDNOTES</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <p style="margin-top:22px"><a class="btn btn-primary btn-sm" href="./index.html">← Return to all stories</a></p>
  </div>`;
}

function setMeta(name, content, attribute = "name") {
  const el = document.querySelector(`meta[${attribute}="${name}"]`);
  if (el && content) el.setAttribute("content", content);
}

/** Update <title>, meta description / Open Graph tags and JSON-LD. */
function applySeo(post) {
  const title = String(post.title || "Untitled story");
  const description = excerpt(post.content, 160);
  const pageUrl = `${SITE_URL}/full.html?id=${encodeURIComponent(post.id)}`;
  const date = toDate(post.createdAt);

  document.title = `${title} — FIELDNOTES`;
  setMeta("description", description);
  setMeta("og:title", `${title} — FIELDNOTES`, "property");
  setMeta("og:description", description, "property");
  setMeta("og:url", pageUrl, "property");
  setMeta("og:type", "article", "property");
  setMeta("twitter:title", `${title} — FIELDNOTES`);
  setMeta("twitter:description", description);

  const image = String(post.image || "").trim();
  if (image) setMeta("og:image", image, "property");

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    mainEntityOfPage: pageUrl,
    author: {
      "@type": "Person",
      name: String(post.author || "Guest writer"),
    },
    publisher: {
      "@type": "Organization",
      name: "FIELDNOTES",
      logo: `${SITE_URL}/assets/favicon.svg`,
    },
    ...(date ? { datePublished: date.toISOString() } : {}),
    ...(image ? { image } : {}),
  };
  const script = document.createElement("script");
  script.type = "application/ld+json";
  script.textContent = JSON.stringify(structuredData);
  document.head.appendChild(script);
}

async function loadPost() {
  if (postId) return fetchPostById(postId);
  if (Number.isInteger(legacyIndex) && legacyIndex >= 0) {
    return fetchPostByLegacyIndex(legacyIndex);
  }
  return null;
}

function wireTools(post, likeState) {
  const status = document.getElementById("toolStatus");
  const likeBtn = document.getElementById("likeButton");
  const likeCount = document.getElementById("likeCount");

  const paintLike = () => {
    likeBtn.setAttribute("aria-pressed", String(likeState.liked));
    likeBtn.querySelector(".heart").textContent = likeState.liked ? "♥" : "♡";
    likeCount.textContent = likeState.liked ? "Liked" : "Like";
    document.getElementById("likeNumber").textContent = String(likeState.likes);
  };
  paintLike();

  likeBtn.addEventListener("click", async () => {
    const wasLiked = likeState.liked;
    likeBtn.disabled = true;
    try {
      await adjustLike(post.id, wasLiked ? -1 : 1);
      likeState.liked = !wasLiked;
      likeState.likes = Math.max(0, likeState.likes + (wasLiked ? -1 : 1));
      try {
        if (likeState.liked) {
          localStorage.setItem(storageKey(post.id), "1");
        } else {
          localStorage.removeItem(storageKey(post.id));
        }
      } catch {
        /* private mode — the tap still counted for this visit */
      }
      paintLike();
      status.textContent = wasLiked ? "Like removed." : "Thanks for the love.";
    } catch (error) {
      console.error("Like failed:", error);
      status.textContent = "Likes are unavailable right now. Please try again later.";
    } finally {
      likeBtn.disabled = false;
    }
  });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      status.textContent = "Link copied.";
    } catch {
      status.textContent = "Copy the URL from your browser address bar.";
    }
  };

  document.getElementById("copyLink").addEventListener("click", copyLink);

  document.getElementById("shareStory").addEventListener("click", async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${post.title || "FIELDNOTES story"} — FIELDNOTES`,
          text: excerpt(post.content, 140),
          url: window.location.href,
        });
      } catch (error) {
        if (error?.name !== "AbortError") status.textContent = "Sharing unavailable here.";
      }
    } else {
      copyLink();
    }
  });
}

function storageKey(postId) {
  return `fieldnotes:liked:${postId}`;
}

function render(post) {
  const title = String(post.title || "Untitled story");
  const author = String(post.author || "Guest writer");
  const category = String(post.category || "General").trim() || "General";
  const date = toDate(post.createdAt);
  const image = String(post.image || "").trim();
  const likes = Math.max(0, Number(post.likes) || 0);
  let storedLike = false;
  try {
    storedLike = localStorage.getItem(storageKey(post.id)) === "1";
  } catch {
    storedLike = false;
  }

  applySeo(post);

  display.innerHTML = `<article class="article">
    <div class="eyebrow">${escapeHtml(category)} / Story</div>
    <h1>${escapeHtml(title)}</h1>
    <p class="dek">${escapeHtml(excerpt(post.content, 200))}</p>

    <div class="byline">
      <span class="avatar" aria-hidden="true">${escapeHtml(initials(author))}</span>
      <span>
        <span class="who">${escapeHtml(author)}</span>
        ${date ? escapeHtml(formatDate(date)) : "Community story"}
        <span class="sep" aria-hidden="true">·</span> ${readingMinutes(post.content)} min read
      </span>
      <span style="margin-left:auto">
        <a href="./index.html?category=${encodeURIComponent(category)}#stories">More in ${escapeHtml(category)} ↗</a>
      </span>
    </div>

    ${image ? `<img class="banner" id="storyBanner" src="${escapeHtml(image)}"
                    alt="${escapeHtml(title)}" width="1200" height="675"
                    loading="eager" fetchpriority="high" decoding="async"
                    referrerpolicy="no-referrer">` : ""}

    <div class="tools">
      <button type="button" class="btn btn-sm" id="likeButton" aria-pressed="false"
              aria-label="Like this story">
        <span class="heart" aria-hidden="true">♡</span>
        <span id="likeCount">Like</span> · <span id="likeNumber">${likes}</span>
      </button>
      <button type="button" class="btn btn-sm btn-quiet" id="copyLink">Copy link</button>
      <button type="button" class="btn btn-sm btn-quiet" id="shareStory">Share story ↗</button>
      <span class="tool-status" id="toolStatus" role="status"></span>
    </div>

    <div class="body-copy">${paragraphsHtml(post.content) || "<p>This story is quietly waiting for its first words.</p>"}</div>

    <p class="end-note">You've reached the end. Thanks for reading FIELDNOTES.</p>
    <div id="relatedSlot"></div>
  </article>`;

  const banner = document.getElementById("storyBanner");
  banner?.addEventListener("error", () => banner.remove(), { once: true });

  wireTools(post, { liked: storedLike, likes });

  // Related stories load after the article paints — they must never
  // delay the story itself.
  fetchRelatedPosts(post)
    .then((related) => {
      if (!related.length) return;
      const slot = document.getElementById("relatedSlot");
      if (!slot) return;
      slot.innerHTML = `<section class="related" aria-labelledby="relatedHeading">
        <h2 id="relatedHeading">Keep exploring</h2>
        <div class="related-grid">
          ${related
            .map((item) => {
              const url = `./full.html?id=${encodeURIComponent(item.id)}`;
              const itemTitle = String(item.title || "Untitled story");
              return `<article class="card">
                <div class="card-body">
                  <div class="meta">
                    <span class="category">${escapeHtml(item.category || "General")}</span>
                    <span>${readingMinutes(item.content)} min read</span>
                  </div>
                  <h2><a href="${url}">${escapeHtml(itemTitle)}</a></h2>
                  <p class="excerpt">${escapeHtml(excerpt(item.content, 140))}</p>
                  <div class="card-bottom">
                    <span class="author">By ${escapeHtml(item.author || "Guest writer")}</span>
                    <a class="read" href="${url}" aria-label="Read story: ${escapeHtml(itemTitle)}">Read ↗</a>
                  </div>
                </div>
              </article>`;
            })
            .join("")}
        </div>
      </section>`;
    })
    .catch(() => {
      /* Related stories are optional garnish; fail silently. */
    });
}

try {
  const post = await loadPost();
  if (!post) {
    display.innerHTML = stateHtml(
      "Story not found",
      "This story may have moved, or the link may be incomplete.",
    );
  } else if (!isPublished(post)) {
    display.innerHTML = stateHtml(
      "Not published yet",
      "This story is still a draft, so there is nothing to read here… yet.",
    );
  } else {
    render(post);
  }
} catch (error) {
  console.error("Could not open story:", error);
  display.innerHTML = stateHtml(
    "Could not open this story",
    "Please check your connection and try again in a moment.",
  );
}

/* Reading progress — rAF-throttled so scrolling stays cheap (INP). */
const progressFill = document.getElementById("progressFill");
let ticking = false;
window.addEventListener(
  "scroll",
  () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progressFill.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
      ticking = false;
    });
  },
  { passive: true },
);
