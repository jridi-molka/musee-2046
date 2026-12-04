for (const lien of document.querySelectorAll("[data-guide-chat]")) {
  lien.addEventListener("click", async (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (document.pointerLockElement) document.exitPointerLock();
    try {
      const { ouvrirGuide } = await import("./guide-widget.js");
      ouvrirGuide("", lien);
    } catch {
      window.location.assign(lien.href);
    }
  });
}
