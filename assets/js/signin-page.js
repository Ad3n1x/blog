/**
 * FIELDNOTES — sign in (create.html).
 * Includes the password-reset flow the page previously lacked.
 */
import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { auth } from "./firebase.js";
import { friendlyAuthError } from "./utils.js";

// Already signed in? Straight to the writer's desk.
onAuthStateChanged(auth, (user) => {
  if (user) window.location.href = "./addblog.html";
});

const form = document.getElementById("signInForm");
const button = document.getElementById("signInButton");
const message = document.getElementById("message");
const forgotButton = document.getElementById("forgotPassword");

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("is-error", isError);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  button.textContent = "Signing in…";
  showMessage("");

  try {
    await signInWithEmailAndPassword(auth, form.email.value.trim(), form.password.value);
    window.location.href = "./addblog.html";
  } catch (error) {
    console.error("Sign in failed:", error);
    showMessage(friendlyAuthError(error, "signin"), true);
    button.disabled = false;
    button.textContent = "Sign in ↗";
    form.password.select();
  }
});

forgotButton.addEventListener("click", async () => {
  const email = form.email.value.trim();
  if (!email) {
    showMessage("Enter your email above first, then tap “Forgot password?” again.", true);
    form.email.focus();
    return;
  }
  forgotButton.disabled = true;
  showMessage("");
  try {
    await sendPasswordResetEmail(auth, email);
    showMessage("Password reset email sent. Check your inbox (and spam folder).");
  } catch (error) {
    console.error("Password reset failed:", error);
    showMessage(friendlyAuthError(error, "reset"), true);
  } finally {
    forgotButton.disabled = false;
  }
});
