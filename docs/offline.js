// Visiting Playground first should also prepare the camera and example pages.
const status = document.querySelector("[data-offline-status]");
function show(text) {
  if (status) status.textContent = text;
}

// WebKit can bypass the service worker for a download navigation. Give the
// browser a local file on click, keeping the original link for normal sharing.
async function prepareDownload(link) {
  const response = await caches.match(link.href);
  if (!response?.ok) return;
  const file = await response.blob();
  link.addEventListener("click", event => {
    event.preventDefault();
    const save = document.createElement("a");
    save.download = link.download || link.pathname.split("/").pop();
    const url = URL.createObjectURL(file);
    save.href = url;
    save.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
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
    await Promise.allSettled(Array.from(document.querySelectorAll("a[download]"), prepareDownload));
    show("This browser is ready to scan and classify offline.");
  } catch {
    show("Offline storage is unavailable in this browser.");
  }
}
prepareOffline();
