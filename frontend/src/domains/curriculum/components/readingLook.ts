/** The reader's look on this device (size, page colour, contents hidden). A plain module, so the server frame can inline the script. */
export const LOOK_KEY = "fip-reading";

/** Runs while the page first parses: the saved look before first paint, so Sepia or a larger size never flashes the default. */
export const READING_PREPAINT = `try{var s=JSON.parse(localStorage.getItem("${LOOK_KEY}")||"{}"),e=document.getElementById("reading");if(e){if(s.theme)e.dataset.reading=s.theme;if(s.size)e.style.setProperty("--reading-size",s.size+"px");if(s.focus)e.dataset.focus=""}}catch(_){}`;

/** The reading last opened on this device ({ id, n, title }): Home's Continue row. */
export const LAST_KEY = "fip-last-reading";
