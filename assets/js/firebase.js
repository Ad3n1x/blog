/**
 * FIELDNOTES — Firebase setup and data access.
 *
 * The web config below is public by design (it ships to every browser);
 * security comes from Firestore rules, not from hiding these values.
 * See firestore.rules and README.md → "Security".
 *
 * SDK is pinned to one version across every page so behaviour is
 * identical everywhere and upgrades are a deliberate, tested change.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { isPublished, sortPosts } from "./utils.js";

const firebaseConfig = {
  apiKey: "AIzaSyDwr9_5onPlyZTBBcZa_JPdh0wBxauvB9Y",
  authDomain: "marchcohort26.firebaseapp.com",
  projectId: "marchcohort26",
  storageBucket: "marchcohort26.appspot.com",
  messagingSenderId: "607896390362",
  appId: "1:607896390362:web:b1dd3b7f55fb84d86af3e3",
  measurementId: "G-5HDDLBXGBT",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

/** Stories live here. (The retired `singleblog.html` page read a different
 *  collection by mistake; that page now redirects here — see README.) */
export const POSTS_COLLECTION = "blogfulldescription";

/** One profile document per account, keyed by Auth UID: users/{uid}. */
export const USERS_COLLECTION = "users";

export { addDoc, collection, doc, getDoc, increment, serverTimestamp, setDoc, updateDoc };

const postsRef = () => collection(db, POSTS_COLLECTION);
const toPost = (docSnap) => ({ id: docSnap.id, ...docSnap.data() });

/**
 * Every published story, newest first.
 *
 * Deliberately an unconstrained collection read with client-side
 * filtering/sorting: legacy documents may be missing `createdAt` or the
 * published flags, and a server `orderBy`/`where` clause would silently
 * drop them. FIELDNOTES is a small blog, so this is cheap; once legacy
 * data is backfilled, switch to a server query with limit + pagination
 * (see README → "Roadmap").
 */
export async function fetchPublishedPosts() {
  const snapshot = await getDocs(postsRef());
  const posts = snapshot.docs.map(toPost).filter(isPublished);
  return sortPosts(posts, "newest");
}

/** A single story by document ID — one read instead of loading them all. */
export async function fetchPostById(id) {
  const snapshot = await getDoc(doc(db, POSTS_COLLECTION, id));
  return snapshot.exists() ? toPost(snapshot) : null;
}

/**
 * Legacy links used `?index=N` (position in an ID-sorted list) before
 * stories were addressed by document ID. Preserve that behaviour so
 * old shared links keep working.
 */
export async function fetchPostByLegacyIndex(index) {
  const snapshot = await getDocs(postsRef());
  const posts = snapshot.docs
    .map(toPost)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return posts[index] ?? null;
}

/**
 * Published stories from the same category, excluding the current one.
 * Uses a targeted server query; returns [] if the category query is not
 * usable for this document (related stories are a nice-to-have).
 */
export async function fetchRelatedPosts(post, count = 3) {
  const category = String(post?.category || "").trim();
  if (!category || !post?.id) return [];
  try {
    const q = query(
      postsRef(),
      where("category", "==", category),
      limit(count + 2),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map(toPost)
      .filter((candidate) => candidate.id !== post.id && isPublished(candidate))
      .slice(0, count);
  } catch {
    return [];
  }
}

/** Exact-title duplicate check with a server query (one read, not all). */
export async function titleExists(title) {
  const q = query(postsRef(), where("title", "==", title), limit(1));
  const snapshot = await getDocs(q);
  return !snapshot.empty;
}

/** Add (delta = 1) or remove (delta = -1) a like, atomically. */
export async function adjustLike(postId, delta) {
  await updateDoc(doc(db, POSTS_COLLECTION, postId), {
    likes: increment(delta),
  });
}
