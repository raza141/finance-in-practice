"use client";

import { useCallback, useEffect, useState } from "react";

interface PipApi {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}

/**
 * Float the calculator (or the study timer) in its own always-on-top window (Document Picture-in-Picture: Chrome, Edge, Firefox 151+),
 * or a small popup where that API is missing (Safari). Either way the caller portals into `target`,
 * so it stays one React tree with one state.
 */
export function usePopOut({ width = 360, height = 700, name = "fip-calc", title = "Calculator · Finance in Practice" } = {}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [win, setWin] = useState<Window | null>(null);

  const close = useCallback(() => {
    win?.close();
    setWin(null);
    setTarget(null);
  }, [win]);

  const open = useCallback(async () => {
    const pip = (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture;
    // Call window.open synchronously inside the click, or popup blockers step in.
    const popup = pip ? null : window.open("", name, `popup,width=${width + 20},height=${height + 20}`);
    const next = pip ? await pip.requestWindow({ width, height }) : popup;
    if (!next) return;
    PopOutStyles.copy(document, next.document);
    next.document.title = title;
    next.addEventListener("pagehide", () => {
      setWin(null);
      setTarget(null);
    });
    setWin(next);
    setTarget(next.document.body);
  }, [width, height, name, title]);

  // Leaving the page takes the floating window with it.
  useEffect(() => () => win?.close(), [win]);

  return { target, open, close };
}

class PopOutStyles {
  /**
   * Stylesheets with a URL are linked (Next writes font files as relative paths, which only resolve against the
   * sheet's own URL); inline sheets are copied rule by rule. The html/body classes carry the font variables and theme.
   */
  static copy(from: Document, to: Document): void {
    to.head.replaceChildren();
    for (const sheet of Array.from(from.styleSheets)) {
      if (sheet.href) {
        const link = to.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        to.head.appendChild(link);
        continue;
      }
      try {
        const style = to.createElement("style");
        style.textContent = Array.from(sheet.cssRules, (r) => r.cssText).join("\n");
        to.head.appendChild(style);
      } catch {
        // A sheet we may not read: nothing to copy.
      }
    }
    to.documentElement.className = from.documentElement.className;
    for (const attr of ["data-theme", "data-palette"]) {
      const value = from.documentElement.getAttribute(attr);
      if (value) to.documentElement.setAttribute(attr, value);
    }
    to.body.className = `${from.body.className} m-0 bg-canvas text-ink`;
  }
}
