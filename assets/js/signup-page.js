/**
 * FIELDNOTES — create account (auth.html).
 *
 * SECURITY: the password exists only in Firebase Authentication.
 * It is never written to Firestore or anywhere else. The profile
 * document (users/{uid}) holds just the display name and email —
 * the old form also collected a postal address and stored the
 * plaintext password in Firestore; both are gone.
 */
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { auth, db, doc, serverTimestamp, setDoc } from "./firebase.js";
import { USERS_COLLECTION } from "./firebase.js";
import { friendlyAuthError, passwordStrength } from "./utils.js";

// Already signed in? Straight to the writer's desk.
onAuthStateChanged(auth, (user) => {
  if (user) window.location.href = "./addblog.html";
});

const form = document.getElementById("signUpForm");
const button = document.getElementById("signUpButton");
const message = document.getElementById("message");
const passwordInput = document.getElementById("password");
const strengthFill = document.getElementById("strengthFill");
const strengthLabel = document.getElementById("strengthLabel");

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("is-error", isError);
}

passwordInput.addEventListener("input", () => {
  const { score, label } = passwordStrength(passwordInput.value);
  strengthFill.style.width = `${score * 25}%`;
  strengthLabel.textContent = passwordInput.value ? label : "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const fullname = form.fullname.value.trim();
  const email = form.email.value.trim();
  const password = form.password.value;

  button.disabled = true;
  button.textContent = "Creating your account…";
  showMessage("");

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    const user = credential.user;

    // Display name on the Auth profile (used to prefill the composer).
    await updateProfile(user, { displayName: fullname }).catch(() => {});

    // Public profile document keyed by UID. NO password, NO address.
    await setDoc(doc(db, USERS_COLLECTION, user.uid), {
      fullname,
      email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((error) => {
      // The account itself was created — don't strand the user here
      // over a profile write. It can be repaired later.
      console.warn("Profile document could not be saved:", error);
    });

    window.location.href = "./addblog.html";
  } catch (error) {
    console.error("Sign up failed:", error);
    showMessage(friendlyAuthError(error, "signup"), true);
    button.disabled = false;
    button.textContent = "Create account ↗";
    if (error?.code === "auth/email-already-in-use") {
      form.email.select();
    }
  }
});
