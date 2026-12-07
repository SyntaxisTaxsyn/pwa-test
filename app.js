const status = document.querySelector("#status");
const buildNumber = document.querySelector("#build-number");

fetch("./build.json", { cache: "no-store" })
  .then((response) => {
    if (!response.ok) throw new Error("Build details are unavailable.");
    return response.json();
  })
  .then(({ build }) => {
    buildNumber.textContent = `Build ${build}`;
  })
  .catch(() => {
    buildNumber.textContent = "Build details unavailable.";
  });

if ("serviceWorker" in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js");
      status.textContent = "Offline support is ready.";
    } catch (error) {
      console.error("Service worker registration failed:", error);
      status.textContent = "Offline support could not be enabled.";
    }
  });
} else {
  status.textContent = "This browser does not support offline mode.";
}
