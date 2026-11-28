import { useEffect, useState } from "react";
export type LayoutMode = "auto" | "mobile" | "desktop";
export function useLayoutMode() {
  const [mode, setMode] = useState<LayoutMode>("auto");
  const [small, setSmall] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("neoteric-layout-mode");
      if (saved === "mobile" || saved === "desktop") setMode(saved);
    } catch { /* The view still works when preferences cannot be stored. */ }
    const media = matchMedia("(max-width: 1023px)");
    const update = () => setSmall(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const changeMode = (value: LayoutMode) => {
    setMode(value);
    try { localStorage.setItem("neoteric-layout-mode", value); } catch { /* Optional preference. */ }
  };
  return { mode, changeMode, mobile: mode === "mobile" || (mode === "auto" && small) };
}
