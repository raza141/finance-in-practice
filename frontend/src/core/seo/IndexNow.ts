import { siteConfig } from "@/core/config/site";

/**
 * Tells Bing (and the other IndexNow engines; ChatGPT search is built on Bing) that pages changed.
 * The key is public by design: it is served at /{KEY}.txt to prove we own the host.
 */
export class IndexNow {
  static readonly KEY = "5ff49b4b5880a96a8eb4fe38a5c6107b";

  static body(urls: readonly string[]) {
    return {
      host: new URL(siteConfig.url).host,
      key: IndexNow.KEY,
      keyLocation: `${siteConfig.url}/${IndexNow.KEY}.txt`,
      urlList: urls.filter((u) => u.startsWith(siteConfig.url)),
    };
  }

  /** Production only; never throws, a failed ping must not fail a publish. */
  static async submit(urls: readonly string[], env: NodeJS.ProcessEnv = process.env): Promise<void> {
    const body = IndexNow.body(urls);
    if (env.VERCEL_ENV !== "production" || body.urlList.length === 0) return;
    try {
      const res = await fetch("https://api.indexnow.org/indexnow", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
      });
      if (!res.ok) console.warn(`IndexNow: HTTP ${res.status}`);
    } catch (err) {
      console.warn("IndexNow failed", err);
    }
  }
}
