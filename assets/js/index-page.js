/**
 * FIELDNOTES home — the reading room.
 *
 * Search, category filters and sorting are reflected in the URL
 * (?q=&category=&sort=) so a view can be bookmarked, shared and
 * restored with the browser back button. Drafts never reach here:
 * fetchPublishedPosts() already excludes them.
 */
import { fetchPublishedPosts } from "./firebase.js";
import {
  escapeHtml,
  excerpt,
  formatDate,
  initials,
  readingMinutes,
  sortPosts,
  toDate,
} from "./utils.js";

const SORTS = ["newest", "oldest", "title", "quickest"];

const display = document.getElementById("display");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearch");
const sortSelect = document.getElementById("sortSelect");
const filtersEl = document.getElementById("filters");
const countEl = document.getElementById("storyCount");

const params = new URLSearchParams(window.location.search);
let activeCategory = params.get("category") || "All";
let activeSort = SORTS.includes(params.get("sort")) ? params.get("sort") : "newest";
let posts = [];

searchInput.value = params.get("q") || "";
sortSelect.value = activeSort;

// Broken cover images remove themselves instead of showing a broken icon.
// (Capture phase: `error` events from <img> don't bubble.)
display.addEventListener(
  "error",
  (event) => {
    if (event.target instanceof HTMLImageElement) {
      event.target.closest(".cover")?.replaceChildren(
        ...[...(event.target.closest(".cover")?.children || [])].filter(
          (node) => node !== event.target,
        ),
      );
    }
  },
  true,
);

function syncUrl() {
  const next = new URLSearchParams();
  const term = searchInput.value.trim();
  if (term) next.set("q", term);
  if (activeCategory !== "All") next.set("category", activeCategory);
  if (activeSort !== "newest") next.set("sort", activeSort);
  const query = next.toString();
  history.replaceState(null, "", query ? `${window.location.pathname}?${query}` : window.location.pathname);
}

function buildFilters() {
  const categories = [
    "All",
    ...new Set(posts.map((post) => String(post.category || "General").trim()).filter(Boolean)),
  ];
  if (!categories.includes(activeCategory)) activeCategory = "All";
  filtersEl.innerHTML = categories
    .map(
      (category) =>
        `<button type="button" class="filter-btn" data-category="${escapeHtml(category)}" aria-pressed="${category === activeCategory}">${escapeHtml(category)}</button>`,
    )
    .join("");
  filtersEl.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      activeCategory = button.dataset.category;
      buildFilters();
      syncUrl();
      render();
    });
  });
}

function updateStats() {
  const categories = new Set(
    posts.map((post) => String(post.category || "General").trim()),
  ).size;
  const totalMinutes = posts.reduce(
    (sum, post) => sum + readingMinutes(post.content),
    0,
  );
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  set("statStories", String(posts.length));
  set("statCategories", String(categories));
  set("statMinutes", `${totalMinutes} min`);
}

function cardHtml(post, position, featured) {
  const url = `./full.html?id=${encodeURIComponent(post.id)}`;
  const title = String(post.title || "Untitled story");
  const category = String(post.category || "General").trim() || "General";
  const author = String(post.author || "Guest writer");
  const date = toDate(post.createdAt);
  const likes = Number(post.likes) || 0;
  const image = String(post.image || "").trim();
  const isFeatured = featured && position === 0;

  const cover = image
    ? `<div class="cover">
         <img src="${escapeHtml(image)}" alt="${escapeHtml(title)}"
              width="${isFeatured ? 1200 : 800}" height="${isFeatured ? 675 : 500}"
              ${isFeatured ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'}
              decoding="async" referrerpolicy="no-referrer">
         <span class="cover-index">FIELDNOTE / ${String(position + 1).padStart(2, "0")}</span>
       </div>`
    : `<div class="cover" aria-hidden="true">
         <span class="cover-index">FIELDNOTE / ${String(position + 1).padStart(2, "0")}</span>
       </div>`;

  return `<article class="card${isFeatured ? " featured" : ""}">
    ${cover}
    <div class="card-body">
      ${isFeatured ? '<span class="featured-flag">Latest story</span>' : ""}
      <div class="meta">
        <span class="category">${escapeHtml(category)}</span>
        <span>${date ? escapeHtml(formatDate(date)) + " · " : ""}${readingMinutes(post.content)} min read</span>
      </div>
      <h2><a href="${url}">${escapeHtml(title)}</a></h2>
      <p class="excerpt">${escapeHtml(excerpt(post.content, isFeatured ? 260 : 200))}</p>
      <div class="card-bottom">
        <span class="author">
          <span class="avatar" style="width:26px;height:26px;font-size:10px" aria-hidden="true">${escapeHtml(initials(author))}</span>
          <span>By ${escapeHtml(author)}</span>
          ${likes > 0 ? `<span class="likes" aria-label="${likes} likes">♥ ${likes}</span>` : ""}
        </span>
        <a class="read" href="${url}" aria-label="Read story: ${escapeHtml(title)}">Read story ↗</a>
      </div>
    </div>
  </article>`;
}

function visiblePosts() {
  const term = searchInput.value.trim().toLowerCase();
  const filtered = posts.filter((post) => {
    const inCategory =
      activeCategory === "All" ||
      String(post.category || "General").trim() === activeCategory;
    if (!inCategory) return false;
    if (!term) return true;
    return [post.title, post.content, post.author, post.category].some((value) =>
      String(value ?? "").toLowerCase().includes(term),
    );
  });
  return sortPosts(filtered, activeSort);
}

function render() {
  const term = searchInput.value.trim();
  clearSearchBtn.hidden = !term;
  const visible = visiblePosts();
  countEl.textContent = `· ${visible.length} ${
    visible.length === 1 ? "story" : "stories"
  }`;
  display.setAttribute("aria-busy", "false");

  if (!posts.length) {
    display.innerHTML = `<div class="state">
      <strong>The first page is yours.</strong>
      No stories have been published here yet. Be the first to write one.
      <br><a class="btn btn-primary btn-sm" href="./auth.html">Write with us ↗</a>
    </div>`;
    return;
  }

  if (!visible.length) {
    display.innerHTML = `<div class="state">
      <strong>No stories found.</strong>
      Nothing matches that ${term ? "search" : "filter"} yet. Try a different word or category.
      <br><button type="button" class="btn btn-sm" data-action="reset">Clear search &amp; filters</button>
    </div>`;
    return;
  }

  const showFeatured =
    !term && activeCategory === "All" && activeSort === "newest" && visible.length > 1;
  display.innerHTML = visible
    .map((post, index) => cardHtml(post, index, showFeatured))
    .join("");
}

function resetView() {
  searchInput.value = "";
  activeCategory = "All";
  activeSort = "newest";
  sortSelect.value = "newest";
  buildFilters();
  syncUrl();
  render();
  searchInput.focus();
}

// One delegated listener handles buttons rendered into dynamic states.
display.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "reset") resetView();
  if (action === "retry") loadPosts();
});

let searchTimer;
searchInput.addEventListener("input", () => {
  clearSearchBtn.hidden = !searchInput.value;
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    syncUrl();
    render();
  }, 160);
});

clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  clearSearchBtn.hidden = true;
  syncUrl();
  render();
  searchInput.focus();
});

sortSelect.addEventListener("change", () => {
  activeSort = sortSelect.value;
  syncUrl();
  render();
});

async function loadPosts() {
  display.setAttribute("aria-busy", "true");
  countEl.textContent = "· Loading stories";
  try {
    posts = await fetchPublishedPosts();
    buildFilters();
    updateStats();
    syncUrl();
    render();
  } catch (error) {
    console.error("Could not load stories:", error);
    countEl.textContent = "· temporarily unavailable";
    display.setAttribute("aria-busy", "false");
    display.innerHTML = `<div class="state">
      <strong>Stories are taking a break.</strong>
      We couldn't connect to the story library. Please check your connection and try again.
      <br><button type="button" class="btn btn-sm" data-action="retry">Try again</button>
    </div>`;
  }
}

loadPosts();
