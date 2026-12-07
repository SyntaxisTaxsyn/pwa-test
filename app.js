const status = document.querySelector("#status");

if ("serviceWorker" in navigator) {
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
