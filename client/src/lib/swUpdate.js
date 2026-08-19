// Service worker registration + "a new version is ready" detection.
//
// An installed PWA can stay open for days without a real navigation, so we
// can't rely on page loads to pick up a deploy: we poll for a new worker and
// let the app surface a refresh prompt when one is waiting.

const UPDATE_POLL_MS = 60 * 60 * 1000;

let waitingWorker = null;
let updateAccepted = false;

/** @param onUpdateReady called when a newer build is installed and waiting. */
export function registerServiceWorker(onUpdateReady) {
  if (!("serviceWorker" in navigator)) return;

  // Only reload for an update the user actually accepted. The first-ever
  // install also fires controllerchange (via clients.claim), and reloading
  // there would be a surprise refresh on someone's first visit.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (updateAccepted) window.location.reload();
  });

  // Called from an effect, which usually runs *after* `load` has fired — so a
  // bare load listener would never run. Wait only if the page is still loading.
  const start = () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        // Already waiting from an earlier visit the user didn't act on.
        if (registration.waiting && navigator.serviceWorker.controller) {
          waitingWorker = registration.waiting;
          onUpdateReady();
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            // No existing controller means this is the first install, not an
            // update — there's nothing for the user to refresh into.
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              waitingWorker = installing;
              onUpdateReady();
            }
          });
        });

        const checkForUpdate = () => registration.update().catch(() => {});
        setInterval(checkForUpdate, UPDATE_POLL_MS);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") checkForUpdate();
        });
      })
      .catch((err) => console.error("SW registration failed:", err));
  };

  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

/** Activates the waiting worker; the resulting controllerchange reloads us. */
export function applyUpdate() {
  if (!waitingWorker) {
    window.location.reload();
    return;
  }
  updateAccepted = true;
  waitingWorker.postMessage({ type: "SKIP_WAITING" });
}
