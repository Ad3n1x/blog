/**
 * FIELDNOTES — the writer's desk (addblog.html).
 *
 * Improvements over the previous composer:
 * - form stays disabled until auth resolves (no flash of usable form)
 * - author name prefilled from the signed-in profile
 * - no "starting likes" field — stories start at 0, honestly
 * - cover image optional, with a live preview
 * - word count + reading time while writing
 * - autosave to this browser (localStorage) so a refresh or crash
 *   never eats a draft; cleared only after a successful save
 * - serverTimestamp() instead of the browser clock
 * - duplicate-title check is one targeted query, not a full scan
 */
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { addDoc, auth, collection, db, doc, getDoc, serverTimestamp, titleExists } from "./firebase.js";
import { POSTS_COLLECTION, USERS_COLLECTION } from "./firebase.js";
import { readingMinutes, wordCount } from "./utils.js";

const DRAFT_KEY = "fieldnotes:composer-draft-v1";
const TITLE_MAX = 140;

const form = document.getElementById("addBlog");
const fieldset = document.getElementById("composerFields");
const submitButton = document.getElementById("submitButton");
const status = document.getElementById("status");
const titleCount = document.getElementById("titleCount");
const contentMeta = document.getElementById("contentMeta");
const imagePreview = document.getElementById("imagePreview");
const imagePreviewImg = document.getElementById("imagePreviewImg");
const savedNote = document.getElementById("savedNote");

let currentUser = null;
let dirty = false;
let submitting = false;

function showStatus(text, { error = false, link = null } = {}) {
  status.replaceChildren();
  if (text) status.append(document.createTextNode(text));
  if (link) {
    status.append(document.createTextNode(" "));
    const anchor = document.createElement("a");
    anchor.href = link.href;
    anchor.textContent = link.text;
    status.append(anchor);
  }
  status.classList.toggle("is-error", error);
}

function refreshCounters() {
  titleCount.textContent = `${form.title.value.length}/${TITLE_MAX}`;
  const words = wordCount(form.content.value);
  contentMeta.textContent =
    words === 0
      ? "No words yet"
      : `${words.toLocaleString()} words · ${readingMinutes(form.content.value)} min read`;
}

function refreshSubmitLabel() {
  submitButton.textContent = form.isPublish.checked
    ? "Publish story ↗"
    : "Save as draft";
}

function refreshImagePreview() {
  const url = form.image.value.trim();
  const valid = /^https:\/\//i.test(url);
  if (!valid) {
    imagePreview.hidden = true;
    imagePreviewImg.removeAttribute("src");
    return;
  }
  imagePreviewImg.src = url;
  imagePreview.hidden = false;
}

function currentDraft() {
  return {
    title: form.title.value,
    category: form.category.value,
    content: form.content.value,
    image: form.image.value,
    author: form.author.value,
    published: form.isPublish.checked,
  };
}

let saveTimer;
function scheduleAutosave() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (!dirty) return; // e.g. timer fires after a successful save cleared the draft
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(currentDraft()));
      savedNote.textContent = "Draft saved in this browser just now.";
    } catch {
      savedNote.textContent = "Autosave unavailable in this browser (private mode?).";
    }
  }, 400);
}

function restoreDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const draft = JSON.parse(raw);
    if (!draft || typeof draft !== "object") return false;
    form.title.value = draft.title || "";
    form.category.value = draft.category || "General";
    form.content.value = draft.content || "";
    form.image.value = draft.image || "";
    form.author.value = draft.author || "";
    form.isPublish.checked = Boolean(draft.published);
    return true;
  } catch {
    return false;
  }
}

form.addEventListener("input", () => {
  dirty = true;
  refreshCounters();
  refreshSubmitLabel();
  refreshImagePreview();
  scheduleAutosave();
});

form.isPublish.addEventListener("change", refreshSubmitLabel);

form.image.addEventListener("error", () => {
  imagePreview.hidden = true;
}, true);

window.addEventListener("beforeunload", (event) => {
  if (dirty && !submitting) {
    event.preventDefault();
    event.returnValue = "";
  }
});

/* ---------- Auth gate + prefill ---------- */

async function prefillAuthor(user) {
  if (form.author.value.trim()) return;
  if (user.displayName) {
    form.author.value = user.displayName;
    return;
  }
  try {
    const snap = await getDoc(doc(db, USERS_COLLECTION, user.uid));
    const profile = snap.exists() ? snap.data() : null;
    if (profile?.fullname) form.author.value = profile.fullname;
  } catch {
    /* fall through to the email-derived name below */
  }
  if (!form.author.value.trim() && user.email) {
    form.author.value = user.email.split("@")[0];
  }
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "./create.html";
    return;
  }
  currentUser = user;
  fieldset.disabled = false;
  const restored = restoreDraft();
  await prefillAuthor(user);
  refreshCounters();
  refreshSubmitLabel();
  refreshImagePreview();
  if (restored) {
    dirty = true;
    showStatus("Welcome back — your autosaved draft was restored.");
  }
});

document.getElementById("logOut").addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "./index.html";
});

/* ---------- Save ---------- */

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser || submitting) return;

  const published = form.isPublish.checked;
  const post = {
    title: form.title.value.trim(),
    content: form.content.value.trim(),
    author: form.author.value.trim(),
    category: form.category.value,
    image: form.image.value.trim(),
    likes: 0,
    // Both flags are written for backward compatibility with older
    // documents/readers; new readers treat either `false` as a draft.
    published,
    isPublish: published,
    authorUid: currentUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  submitting = true;
  submitButton.disabled = true;
  submitButton.textContent = published ? "Publishing…" : "Saving draft…";
  showStatus("");

  try {
    if (await titleExists(post.title)) {
      showStatus("A story with this title already exists. Try a different title.", {
        error: true,
      });
      return;
    }

    const ref = await addDoc(collection(db, POSTS_COLLECTION), post);

    window.clearTimeout(saveTimer);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    dirty = false;
    savedNote.textContent = "";
    const view = published
      ? { href: `./full.html?id=${ref.id}`, text: "View your story ↗" }
      : null;
    form.reset();
    form.category.value = "General";
    form.isPublish.checked = false;
    await prefillAuthor(currentUser);
    refreshCounters();
    refreshSubmitLabel();
    refreshImagePreview();
    showStatus(
      published ? "Your story is live." : "Draft saved. Only you can find it in Firestore for now — publish it when it's ready.",
      { link: view },
    );
  } catch (error) {
    console.error("Could not save story:", error);
    showStatus("Could not save your story. Check your connection and try again.", {
      error: true,
    });
  } finally {
    submitting = false;
    submitButton.disabled = false;
    refreshSubmitLabel();
  }
});
