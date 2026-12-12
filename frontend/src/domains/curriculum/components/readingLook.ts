/** The reader's look on this device (size, page colour, contents hidden). A plain module, so the server frame can inline the script. */
export const LOOK_KEY = "fip-reading";

/** The portal's light/dark choice on this device (PortalTheme): a dark portal opens the reader on its Dark sheet. */
export const PORTAL_THEME_KEY = "fip-portal-theme";

/** Runs while the page first parses: the saved look before first paint, so Sepia or a larger size never flashes the default. */
export const READING_PREPAINT = `try{var s=JSON.parse(localStorage.getItem("${LOOK_KEY}")||"{}"),e=document.getElementById("reading");if(e){var t=s.theme||(localStorage.getItem("${PORTAL_THEME_KEY}")==="dark"?"dark":"");if(t)e.dataset.reading=t;if(s.size)e.style.setProperty("--reading-size",s.size+"px");if(s.focus)e.dataset.focus=""}}catch(_){}`;

/** The reading last opened on this device ({ id, n, title }): Home's Continue row. */
export const LAST_KEY = "fip-last-reading";
