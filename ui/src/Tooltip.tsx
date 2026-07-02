import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface TipState {
  text: string;
  x: number;
  y: number;
  below: boolean;
}

function getLabel(el: HTMLElement): string {
  // Check data-native-title first (set when we've already suppressed the title attr)
  return (el.dataset.nativeTitle || el.getAttribute("title") || el.getAttribute("aria-label") || "").trim();
}

function isTipTarget(el: HTMLElement): boolean {
  return el.matches("button, [role='button'], a[title], a[aria-label]") && Boolean(getLabel(el));
}

function suppressTitle(el: HTMLElement) {
  const t = el.getAttribute("title");
  if (t !== null && t !== "") {
    el.dataset.nativeTitle = t;
    el.setAttribute("title", "");
  }
}

function restoreTitle(el: HTMLElement) {
  if ("nativeTitle" in el.dataset) {
    el.setAttribute("title", el.dataset.nativeTitle!);
    delete el.dataset.nativeTitle;
  }
}

export function GlobalTooltip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const [visible, setVisible] = useState(false);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    const clearAll = () => {
      if (showTimer.current) clearTimeout(showTimer.current);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };

    const findTarget = (from: EventTarget | null): HTMLElement | null => {
      let el = from as Element | null;
      while (el && el !== document.body) {
        if (el instanceof HTMLElement && isTipTarget(el)) return el;
        el = el.parentElement;
      }
      return null;
    };

    const onOver = (e: MouseEvent) => {
      const target = findTarget(e.target);
      if (!target) {
        if (showTimer.current) clearTimeout(showTimer.current);
        return;
      }
      const text = getLabel(target);
      if (!text) return;

      // Blank the title immediately so the browser never shows its native tooltip
      suppressTitle(target);

      clearAll();
      showTimer.current = window.setTimeout(() => {
        const rect = target.getBoundingClientRect();
        const x = Math.round(rect.left + rect.width / 2);
        const y = Math.round(rect.top);
        const below = y < 50;
        setTip({ text, x, y, below });
        requestAnimationFrame(() => setVisible(true));
      }, 380);
    };

    const onOut = (e: MouseEvent) => {
      const related = e.relatedTarget as Element | null;
      const target = findTarget(e.target);
      // Always restore title so it works correctly for subsequent hovers
      if (target) restoreTitle(target);
      if (target && related && target.contains(related)) return;
      clearAll();
      setVisible(false);
      hideTimer.current = window.setTimeout(() => setTip(null), 160);
    };

    const onDown = () => { clearAll(); setVisible(false); setTip(null); };

    document.addEventListener("mouseover", onOver, { passive: true });
    document.addEventListener("mouseout", onOut, { passive: true });
    document.addEventListener("mousedown", onDown, { passive: true });
    document.addEventListener("scroll", onDown, { passive: true });

    return () => {
      document.removeEventListener("mouseover", onOver);
      document.removeEventListener("mouseout", onOut);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("scroll", onDown);
      clearAll();
    };
  }, []);

  if (!tip) return null;

  const style: React.CSSProperties = {
    position: "fixed",
    left: tip.x,
    ...(tip.below
      ? { top: tip.y + 34 }
      : { top: tip.y - 8, transform: "translate(-50%, -100%)" }),
    ...(tip.below ? { transform: "translateX(-50%)" } : {}),
    background: "var(--ink-800)",
    border: "1px solid var(--line-soft)",
    color: "var(--paper)",
    fontSize: 11,
    fontWeight: 500,
    lineHeight: 1.3,
    letterSpacing: "0.01em",
    whiteSpace: "nowrap",
    padding: "5px 10px",
    borderRadius: 7,
    zIndex: 999999,
    pointerEvents: "none",
    boxShadow: "0 4px 14px rgba(0,0,0,0.45)",
    opacity: visible ? 1 : 0,
    transition: "opacity 0.12s ease",
  };

  return createPortal(<div style={style}>{tip.text}</div>, document.body);
}
