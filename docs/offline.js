// Visiting Playground first should also prepare the camera and example pages.
const status = document.querySelector("[data-offline-status]");
function show(text) {
  if (status) status.textContent = text;
}

async function prepareOffline() {
  if (!("serviceWorker" in navigator)) return show("This browser can’t save the app for offline use.");
  try {
    const registration = await navigator.serviceWorker.register("./sw.js");
    const installing = registration.installing;
    if (installing) {
      installing.addEventListener("statechange", () => {
        if (installing.state === "redundant" && !registration.active) {
          show("The offline download failed. Reconnect and reload to try again.");
        }
      });
    }
    await navigator.serviceWorker.ready;
    show("This browser is ready to scan and classify offline.");
  } catch {
    show("Offline storage is unavailable in this browser.");
  }
}
prepareOffline();
