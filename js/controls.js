export function bindControls({
  onSelectFreq,
  onPurge,
  onPulse,
  onPauseToggle,
  onCanvasPointerDown
}) {
  const handleKeyDown = (e) => {
    if (e.repeat) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "1") {
      onSelectFreq?.("dawn");
    } else if (e.key === "2") {
      onSelectFreq?.("eclipse");
    } else if (e.key === "3") {
      onSelectFreq?.("zenith");
    } else if (e.key === "q" || e.key === "Q" || e.key === "r" || e.key === "R") {
      onPurge?.();
    } else if (e.code === "Space" || e.key === "Shift") {
      const gameActive = document.getElementById("screen-game")?.classList.contains("screen--active");
      if (gameActive) {
        e.preventDefault();
        onPulse?.();
      }
    } else if (e.key === "Escape" || e.key === "p" || e.key === "P") {
      onPauseToggle?.();
    }
  };

  window.addEventListener("keydown", handleKeyDown);

  return () => {
    window.removeEventListener("keydown", handleKeyDown);
  };
}
