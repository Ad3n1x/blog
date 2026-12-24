/* FIELDNOTES — tiny shared behaviours for every page.
   Loaded as a classic script before each page's module script. */
(function () {
  "use strict";

  // Footer year (every page): <span data-year></span>
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  // Show/hide password toggles used on the auth pages:
  // <button data-pw-toggle="password-input-id">
  document.querySelectorAll("[data-pw-toggle]").forEach(function (button) {
    button.addEventListener("click", function () {
      var input = document.getElementById(button.getAttribute("data-pw-toggle"));
      if (!input) return;
      var willShow = input.type === "password";
      input.type = willShow ? "text" : "password";
      button.textContent = willShow ? "Hide" : "Show";
      button.setAttribute("aria-pressed", String(willShow));
      button.setAttribute(
        "aria-label",
        willShow ? "Hide password" : "Show password"
      );
      input.focus();
    });
  });

  // Vercel Web Analytics (the same /_vercel/insights endpoint the site
  // originally used). Only injected on a real deployment — never on
  // localhost or the sandboxed preview, where it would just 404.
  var host = window.location.hostname;
  var isLocalPreview =
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".e2b.app");
  if (!isLocalPreview) {
    window.va =
      window.va ||
      function () {
        (window.vaq = window.vaq || []).push(arguments);
      };
    var script = document.createElement("script");
    script.defer = true;
    script.src = "/_vercel/insights/script.js";
    document.head.appendChild(script);
  }
})();
