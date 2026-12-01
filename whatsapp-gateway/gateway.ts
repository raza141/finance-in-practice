/**
 * WhatsApp gateway: runs on the owner's Mac, links one WhatsApp number through
 * Baileys (WhatsApp Web's linked-device protocol) and sends what the website
 * queues. Nothing connects in: it polls POST <SITE_URL>/api/whatsapp/gateway
 * when the site last told it to (each poll wakes a metered database),
 * reports its state and results, and gets back the next messages and any
 * link/unlink command from the admin page (linking shows a QR code there). Invoices and receipts are printed to
 * PDF from their public page with the Mac's own Chrome (headless).
 *
 *   npm start            # reads .env (variables: README → Environment)
 *
 * Node runs this file with type stripping only: no enums, no constructor
 * parameter properties.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import makeWASocket, { Browsers, DisconnectReason, fetchLatestWaWebVersion, useMultiFileAuthState } from "baileys";
import type { WAMessage, WASocket } from "baileys";
import pino from "pino";

type LinkState = "offline" | "connecting" | "pairing" | "connected" | "logged_out";
type Result = { id: string; ok: boolean; error?: string; sentTo?: string };
type Inbound = { phone: string; text: string };
type Reply = {
  command: { type: "link" } | { type: "unlink" } | null;
  on: boolean;
  messages: { id: string; to: string; text: string; pdfUrl: string | null; fileName: string | null }[];
  scan: Record<string, string> | null;
  /** When to poll again. */
  waitSeconds?: number;
};

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);

class Config {
  readonly site: string;
  readonly secret: string;
  readonly authDir: string;
  readonly chrome: string;
  /** Seconds between polls when the site hasn't said (it failed, or is an older version). Each poll wakes the database. */
  readonly pollSeconds: number;

  constructor(env: NodeJS.ProcessEnv) {
    this.site = (env.SITE_URL ?? "").replace(/\/+$/, "");
    this.secret = env.WHATSAPP_GATEWAY_SECRET ?? "";
    this.authDir = resolve(env.AUTH_DIR || "auth");
    this.chrome = env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    this.pollSeconds = Math.max(15, Number(env.POLL_SECONDS) || 3600);
    if (!/^https?:\/\//.test(this.site)) throw new Error("SITE_URL is not set (e.g. https://financeinpractice.me)");
    if (this.secret.length < 32) throw new Error("WHATSAPP_GATEWAY_SECRET is not set (32+ characters, same as on Vercel)");
  }
}

/** The website's gateway endpoint. */
class SiteApi {
  private readonly config: Config;

  constructor(config: Config) {
    this.config = config;
  }

  async poll(report: { state: LinkState; phone: string | null; qr: string | null; expired: boolean; results: Result[]; inbound: Inbound[] }): Promise<Reply> {
    const response = await fetch(`${this.config.site}/api/whatsapp/gateway`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.config.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(70_000),
    });
    if (!response.ok) throw new Error(`Site answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return (await response.json()) as Reply;
  }
}

/** Prints a document page to PDF with headless Chrome. The user agent tells the page not to count it as the client viewing it. */
class PdfPrinter {
  static readonly MAX_BYTES = 15 * 1024 * 1024;
  private readonly chrome: string;

  constructor(chrome: string) {
    this.chrome = chrome;
  }

  async print(url: string): Promise<Buffer> {
    // Chrome prints error pages too: never attach a "not found" or "link expired" page.
    const check = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!check.ok) throw new Error(`Document page answered ${check.status}`);
    if ((await check.text()).includes("This link has expired")) throw new Error("Document link has expired: renew it on the invoice page");
    const dir = await mkdtemp(join(tmpdir(), "fip-pdf-"));
    const out = join(dir, "document.pdf");
    try {
      await promisify(execFile)(
        this.chrome,
        [
          "--headless=new",
          "--disable-gpu",
          "--no-first-run",
          "--no-pdf-header-footer",
          `--user-data-dir=${join(dir, "profile")}`,
          "--user-agent=Mozilla/5.0 (Macintosh) FIPWhatsAppGateway",
          "--virtual-time-budget=8000",
          `--print-to-pdf=${out}`,
          url,
        ],
        { timeout: 60_000 },
      );
      const pdf = await readFile(out);
      if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new Error("Chrome did not produce a PDF");
      if (pdf.length > PdfPrinter.MAX_BYTES) throw new Error("PDF too large for WhatsApp");
      return pdf;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

/** One linked WhatsApp number. The session lives in authDir: treat that folder like a password. */
class WhatsAppLink {
  state: LinkState = "offline";
  phone: string | null = null;
  /** The QR to scan while linking (WhatsApp rotates it every ~20 s). */
  qr: string | null = null;
  /** Set when a QR round ran out unscanned; reported once so the site drops the Link request. */
  expired = false;
  readonly inbound: Inbound[];

  private readonly authDir: string;
  /** STOP/START replies the site hasn't had yet. On disk, so a restart during an outage can't lose a STOP. */
  private readonly inboundFile: string;
  private sock: WASocket | null = null;
  private linking = false;
  /** When a QR was last scanned (ms). */
  private pairedAt = 0;
  private stopping = false;
  private readonly logger = pino({ level: process.env.LOG_LEVEL || "warn" });

  constructor(authDir: string) {
    this.authDir = authDir;
    this.inboundFile = join(dirname(authDir), "inbound.json");
    try {
      this.inbound = JSON.parse(readFileSync(this.inboundFile, "utf8")) as Inbound[];
    } catch {
      this.inbound = []; // none waiting
    }
  }

  saveInbound(): void {
    writeFileSync(this.inboundFile, JSON.stringify(this.inbound), { mode: 0o600 });
  }

  /** A QR round is running. */
  get isLinking(): boolean {
    return this.linking;
  }

  /**
   * A QR was scanned in the last minute. The admin's Link request stays pending until the site sees
   * "connected", so for that long it must not start a new round: that would wipe the session just made.
   */
  get justPaired(): boolean {
    return Date.now() - this.pairedAt < 60_000;
  }

  get hasSession(): boolean {
    return existsSync(join(this.authDir, "creds.json"));
  }

  /** Connects with the saved session; with `link`, starts fresh and shows QR codes (one round, ~3 minutes). */
  async connect(link = false): Promise<void> {
    this.close();
    this.stopping = false;
    this.linking = link;
    if (link) await rm(this.authDir, { recursive: true, force: true });
    await mkdir(this.authDir, { recursive: true, mode: 0o700 });
    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
    // The version bundled with Baileys goes stale and WhatsApp then refuses to link.
    const { version } = await fetchLatestWaWebVersion({}).catch(() => ({ version: undefined }));
    this.state = "connecting";
    this.qr = null;
    const sock = makeWASocket({
      auth: state,
      version,
      logger: this.logger,
      browser: Browsers.macOS("Chrome"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    this.sock = sock;
    let newLogin = false;
    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", async (update) => {
      if (sock !== this.sock) return;
      if (update.isNewLogin) newLogin = true;
      if (update.qr) {
        // Not linked. QR codes only while the owner is linking from the admin page.
        if (!this.linking) {
          log("Not linked: click Link on the admin WhatsApp page.");
          this.state = "logged_out";
          this.close();
          return;
        }
        this.qr = update.qr;
        this.state = "pairing";
      }
      if (update.connection === "open") {
        if (this.linking) this.pairedAt = Date.now();
        this.state = "connected";
        this.qr = null;
        this.linking = false;
        this.phone = (sock.user?.id ?? "").split(":")[0].split("@")[0] || null;
        log(`Connected as +${this.phone}`);
      }
      if (update.connection === "close") {
        const code = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        log(`Connection closed (${code ?? "no code"}: ${update.lastDisconnect?.error?.message ?? "-"})`);
        this.sock = null;
        this.qr = null;
        if (this.stopping) return;
        if (code === DisconnectReason.loggedOut) {
          log("Logged out by WhatsApp (unlinked on the phone, or banned). Session removed.");
          await rm(this.authDir, { recursive: true, force: true });
          this.state = "logged_out";
          this.phone = null;
          return;
        }
        const linked = Boolean(sock.authState.creds.registered) || newLogin;
        if (this.linking && !linked) {
          // The QR round ran out unscanned: stop until the owner clicks Link again.
          log("QR not scanned in time: click Link again.");
          this.linking = false;
          this.expired = true;
          this.state = "logged_out";
          return;
        }
        // After scanning WhatsApp asks for a restart (515); other drops are network. Reconnect with the saved session.
        if (this.linking) this.pairedAt = Date.now();
        this.linking = false;
        this.state = "connecting";
        await sleep(code === DisconnectReason.restartRequired ? 500 : 5_000);
        if (!this.sock && !this.stopping) await this.connect().catch((e) => log("Reconnect failed", e));
      }
    });
    // Both types: "append" is what arrived while this Mac was asleep or disconnected, a STOP included.
    sock.ev.on("messages.upsert", ({ messages }) => {
      for (const m of messages) this.receive(m);
    });
  }

  /** Only STOP / START replies leave the Mac; other messages stay on the phone. */
  private receive(m: WAMessage): void {
    if (m.key.fromMe) return;
    const text = (m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? "").trim();
    if (!/^(stop|unsubscribe|start)[.!]*$/i.test(text)) return;
    // Newer chats address people by LID; the phone number then comes in remoteJidAlt.
    const jid = [m.key.remoteJid, m.key.remoteJidAlt].find((j) => j?.endsWith("@s.whatsapp.net"));
    const phone = jid?.split("@")[0].split(":")[0];
    if (phone && /^[0-9]{8,15}$/.test(phone)) {
      this.inbound.push({ phone, text });
      this.saveInbound();
    }
    else log("A STOP/START reply came without a phone number; handle it by hand.");
  }

  async send(to: string, text: string, pdf: { data: Buffer; fileName: string } | null): Promise<void> {
    if (!this.sock || this.state !== "connected") throw new Error("Not connected");
    const [found] = (await this.sock.onWhatsApp(to)) ?? [];
    if (!found?.exists) throw new Error(`+${to} is not on WhatsApp`);
    if (pdf) await this.sock.sendMessage(found.jid, { document: pdf.data, mimetype: "application/pdf", fileName: pdf.fileName, caption: text });
    else await this.sock.sendMessage(found.jid, { text });
  }

  async logout(): Promise<void> {
    this.stopping = true;
    try {
      await this.sock?.logout();
    } catch (error) {
      log("Logout call failed (removing the session anyway)", error);
    }
    this.close();
    await rm(this.authDir, { recursive: true, force: true });
    this.state = "logged_out";
    this.phone = null;
    this.qr = null;
  }

  /** The owner's Off switch: disconnect but keep the session, so On reconnects without pairing. */
  pause(): void {
    this.stopping = true;
    this.linking = false;
    this.close();
    this.state = "offline";
    this.qr = null;
  }

  close(): void {
    const sock = this.sock;
    this.sock = null;
    sock?.end(undefined);
  }
}

class Gateway {
  private readonly config: Config;
  private readonly api: SiteApi;
  private readonly link: WhatsAppLink;
  private readonly printer: PdfPrinter;
  private results: Result[] = [];
  /** What the last poll reported. */
  private reported: LinkState = "offline";
  /** Replies the last failed poll couldn't hand over: they retry with the next poll, not at once. */
  private unsent = 0;
  private failures = 0;

  constructor(config: Config) {
    this.config = config;
    this.api = new SiteApi(config);
    this.link = new WhatsAppLink(config.authDir);
    this.printer = new PdfPrinter(config.chrome);
  }

  async run(): Promise<void> {
    await this.lock();
    // Connects on the first poll, once the site says the switch is on.
    this.link.state = this.link.hasSession ? "offline" : "logged_out";
    for (;;) {
      let wait: number;
      try {
        wait = await this.tick();
        this.failures = 0;
      } catch (error) {
        log("Poll failed:", error instanceof Error ? error.message : error);
        wait = this.retryAfter(error);
      }
      await this.waitForNextPoll(wait);
    }
  }

  /**
   * No connection costs the database nothing, so retry each minute. An answer that is an error may have woken it:
   * one retry after 5 minutes (a blip mustn't lose a reminder), then the slow interval.
   */
  private retryAfter(error: unknown): number {
    if (error instanceof TypeError && error.message === "fetch failed") return 60_000;
    this.failures++;
    return Math.min(this.failures === 1 ? 300 : Infinity, this.config.pollSeconds) * 1000;
  }

  /**
   * Sleeps on the wall clock (timers stand still while the Mac sleeps). Ends early for a STOP/START reply, or
   * once connected when the last poll said otherwise (that poll could send nothing). Local only: no requests.
   */
  private async waitForNextPoll(ms: number): Promise<void> {
    const until = Date.now() + ms;
    let notBefore = 0;
    for (;;) {
      const now = Date.now();
      const early = this.link.inbound.length > this.unsent || (this.link.state === "connected" && this.reported !== "connected");
      if ((early || now >= until) && now >= notBefore) return;
      await sleep(1_000);
      // The Mac just woke: give WhatsApp time to notice the dead socket and reconnect before taking messages.
      if (Date.now() - now > 60_000) notBefore = Date.now() + 20_000;
    }
  }

  /** One poll: report, obey a command, send what came back. Returns how long to wait before the next poll. */
  private async tick(): Promise<number> {
    const results = this.results;
    const inbound = this.link.inbound.splice(0);
    this.reported = this.link.state;
    let reply: Reply;
    try {
      const expired = this.link.expired;
      reply = await this.api.poll({ state: this.link.state, phone: this.link.phone, qr: this.link.qr, expired, results, inbound });
      if (expired) this.link.expired = false;
    } catch (error) {
      this.link.inbound.unshift(...inbound); // try again next poll
      this.unsent = inbound.length;
      throw error;
    }
    this.unsent = 0;
    if (inbound.length > 0) this.link.saveInbound();
    const wait = Number.isFinite(reply.waitSeconds) ? Math.min(14 * 3_600, Math.max(15, reply.waitSeconds!)) * 1000 : this.config.pollSeconds * 1000;
    this.results = this.results.filter((r) => !results.includes(r));
    if (reply.scan) log("Scan:", reply.scan);

    const command = reply.command;
    // The site sends no messages and no link command while off ("Link" turns it on).
    if (reply.on === false && command?.type !== "unlink") {
      if (this.link.state !== "offline" && this.link.state !== "logged_out") {
        log("Switched off (admin): disconnected, session kept");
        this.link.pause();
      }
      return wait;
    }
    if (reply.on !== false && this.link.state === "offline" && this.link.hasSession && !command) {
      log("Switched on: connecting");
      await this.link.connect();
      return 5_000;
    }
    if (command?.type === "unlink" && this.link.state !== "logged_out") {
      log("Unlinking (admin)");
      await this.link.logout();
      return 1_000;
    }
    // Link: one QR round. The site clears the request once linked (or when the round runs out), so a
    // pending request while connected means "switch to another number".
    if (command?.type === "link" && !this.link.isLinking && !this.link.justPaired) {
      log("Linking (admin): showing a QR code");
      if (this.link.state === "connected") await this.link.logout();
      await this.link.connect(true);
      return 3_000;
    }
    if (command) return 5_000; // linking: poll fast so the page shows each new QR

    for (const m of reply.messages) {
      try {
        const pdf = m.pdfUrl ? { data: await this.printer.print(m.pdfUrl), fileName: m.fileName ?? "document.pdf" } : null;
        await this.link.send(m.to, m.text, pdf);
        this.results.push({ id: m.id, ok: true, sentTo: m.to });
        log(`Sent ${m.id} to +${m.to}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.results.push({ id: m.id, ok: false, error: message.slice(0, 300) });
        log(`Failed ${m.id}: ${message}`);
      }
      // A person's pace, not a bot's.
      await sleep(3_000 + Math.random() * 5_000);
    }
    return reply.messages.length > 0 ? 1_000 : wait;
  }

  /** One gateway per session folder: two would fight over the same linked device. */
  private async lock(): Promise<void> {
    const file = join(dirname(this.config.authDir), "gateway.pid");
    if (existsSync(file)) {
      const pid = Number(await readFile(file, "utf8"));
      try {
        if (pid && pid !== process.pid) {
          process.kill(pid, 0);
          throw new Error(`Another gateway is running (pid ${pid}). Stop it first.`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    await writeFile(file, String(process.pid));
    const release = () => rm(file, { force: true }).finally(() => process.exit(0));
    process.once("SIGINT", release);
    process.once("SIGTERM", release);
  }
}

await new Gateway(new Config(process.env)).run();
