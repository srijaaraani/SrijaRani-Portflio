/* =========================================================================
   CONTENT STORE
   One place that both the website and the admin panel read from.

   Two layers:
   • PUBLISHED: what visitors see. Starts as js/content.js; replaced each
     time you press Save in the admin panel.
   • DRAFT: your unsaved admin edits. Only the admin panel and the preview
     (the site opened with ?preview) show it.

   Where it lives:
   • The database (Supabase, see js/config.js) is the source of truth.
   • This browser keeps a copy in localStorage, so pages paint instantly and
     the preview tab follows the admin tab as you type.
   • If the database can't be reached, everything still works from
     js/content.js / the local copy.
   ========================================================================= */
(function () {
  const PUB = "portfolio.content.v1";
  const DRAFT = "portfolio.content.draft.v1";
  // Set while this browser has draft edits the database hasn't received yet
  // (e.g. you left for Preview mid-upload). Those always win over the database's copy.
  const PENDING = "portfolio.content.draft.pending";
  // The database keeps one table per section (see supabase/schema.sql)
  const TABLES = ["profile", "marquee_items", "skills", "projects", "certifications", "education", "connect_links", "current_status"];
  const LISTS = ["skills", "projects", "creativeProjects", "certifications", "education", "links"];
  const clone = (o) => JSON.parse(JSON.stringify(o || {}));
  const arr = (v) => (Array.isArray(v) ? v : []);
  const defaults = clone(window.PORTFOLIO);
  // Compare content regardless of key order (the database returns keys in its own order)
  const canon = (v) =>
    Array.isArray(v) ? v.map(canon)
    : v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => ((o[k] = canon(v[k])), o), {})
    : v;
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

  // Fill gaps so older saved data (or a half-filled content.js) never breaks the page.
  function normalize(d) {
    d.profile = d.profile || {};
    d.marquee = d.marquee || {};
    d.marquee.stack = arr(d.marquee.stack);
    d.marquee.other = arr(d.marquee.other);
    // Current status: { date, title, subtitle } (the hero tag)
    const cur = d.current && typeof d.current === "object" ? d.current : {};
    d.current = { date: cur.date || "", title: cur.title || "", subtitle: cur.subtitle || "" };
    // Connect links used to be a single profile.github field
    if (!Array.isArray(d.links)) d.links = d.profile.github ? [{ title: "GitHub", link: d.profile.github, icon: "github" }] : [];
    delete d.profile.github;
    LISTS.forEach((k) => (d[k] = arr(d[k])));
    // Education used to have one "place" line; it is now school + location.
    d.education = d.education.map((e) => {
      if (!e || e.school != null || e.location != null || !e.place) return e;
      const i = e.place.indexOf(",");
      const { place, ...rest } = e;
      return { ...rest, school: i < 0 ? place : place.slice(0, i).trim(), location: i < 0 ? "" : place.slice(i + 1).trim() };
    });
    return d;
  }
  const shape = (saved) => {
    const base = clone(defaults);
    return normalize({ ...base, ...saved, profile: { ...base.profile, ...((saved && saved.profile) || {}) } });
  };

  function read(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? shape(JSON.parse(raw)) : null;
    } catch (e) {
      return null; // bad or blocked storage
    }
  }
  const write = (key, d) => { try { localStorage.setItem(key, JSON.stringify(normalize(clone(d)))); } catch (e) {} };
  const drop = (key) => { try { localStorage.removeItem(key); } catch (e) {} };
  const markPending = (on) => { try { on ? localStorage.setItem(PENDING, "1") : localStorage.removeItem(PENDING); } catch (e) {} };
  const isPending = () => { try { return localStorage.getItem(PENDING) === "1"; } catch (e) { return false; } };
  try { localStorage.removeItem("portfolio.content.draft.at"); } catch (e) {} // old clock-based marker

  /** What visitors see. */
  const get = () => read(PUB) || normalize(clone(defaults));
  /** Unsaved admin edits (falls back to the published content). */
  const getDraft = () => read(DRAFT) || get();
  /** True when the draft differs from what is published. */
  const hasDraft = () => {
    const d = read(DRAFT);
    return !!d && !same(d, get());
  };

  const listeners = { published: new Set(), draft: new Set() };
  function emit(which) {
    if (which !== "draft") listeners.published.forEach((fn) => fn(get()));
    listeners.draft.forEach((fn) => fn(getDraft())); // the draft falls back to published, so it always hears both
  }

  /* ---------------------------------------------------------------------
     Database (Supabase)
     --------------------------------------------------------------------- */
  const cfg = window.PORTFOLIO_DB || {};
  let db = null;
  try {
    if (window.supabase && cfg.url && cfg.key) {
      // The admin session lives in sessionStorage: it survives Preview, Back and
      // reload in the same browser tab, and ends on Lock or when the tab closes.
      let tabStorage = null;
      try { tabStorage = window.sessionStorage; } catch (e) {}
      db = window.supabase.createClient(cfg.url, cfg.key, {
        auth: {
          persistSession: !!tabStorage,
          storage: tabStorage || undefined,
          storageKey: "portfolio.admin.auth",
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      });
    }
  } catch (e) {
    console.warn("[store] database client not available", e);
  }
  let isAdmin = false;

  // Read one stage ("published" or "draft") as a whole document; null when there is none.
  // Row ids stay in the database: the site and the admin panel work without them.
  async function fetchStage(stage) {
    const { data, error } = await db.rpc("get_content", { p_stage: stage });
    if (error) throw error;
    if (!data) return null;
    LISTS.forEach((k) => {
      if (Array.isArray(data[k])) data[k] = data[k].map(({ id, ...rest }) => rest);
    });
    return data;
  }

  // Bring the database's copy into this browser
  function takePublished(doc) {
    if (!doc) return false;
    const d = shape(doc);
    if (same(d, read(PUB))) return false;
    write(PUB, d);
    return true;
  }

  /** Load the latest content from the database. */
  async function sync() {
    if (!db) return;
    const pub = await fetchStage("published");
    let changed = takePublished(pub);

    if (isAdmin) {
      // First time: put what this browser has as the live content
      if (!pub) {
        const { error: e } = await db.rpc("publish", { doc: get() });
        if (e) throw e;
      }
      const draft = isPending() ? null : await fetchStage("draft");
      if (isPending()) {
        pushDraftSoon(0); // this browser's edits are newer: send them, keep them
      } else if (draft) {
        const d = shape(draft);
        if (!same(d, read(DRAFT))) {
          if (same(d, get())) drop(DRAFT);
          else write(DRAFT, d);
          changed = true;
        }
      } else if (hasDraft()) {
        pushDraftSoon(0); // unsaved edits from this browser: keep them in the database too
      } else if (read(DRAFT)) {
        drop(DRAFT);
        changed = true;
      }
    }
    if (changed) emit("published");
  }

  // Admin edits reach the database shortly after you stop typing
  let pushTimer = null;
  let pushing = Promise.resolve();
  function pushDraftSoon(delay = 600) {
    if (!db || !isAdmin) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      pushing = pushing.then(pushDraftNow, pushDraftNow);
    }, delay);
  }
  async function pushDraftNow() {
    if (!db || !isAdmin) return;
    const d = read(DRAFT);
    const sent = JSON.stringify(d);
    const res = d && !same(d, get())
      ? await db.rpc("save_draft", { doc: d })
      : await db.rpc("discard_draft");
    if (res.error) { console.warn("[store] draft not stored in the database yet:", res.error.message); return; }
    // Received, and nothing new typed meanwhile: the database is up to date
    if (JSON.stringify(read(DRAFT)) === sent) markPending(false);
  }

  // Live updates: someone pressed Save → every open page of the site refreshes
  function listen() {
    if (!db) return;
    // A Save rewrites several tables at once: wait for the burst to settle, then re-read
    let timer = null;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        fetchStage("published")
          .then((pub) => { if (takePublished(pub)) emit("published"); })
          .catch((e) => console.warn("[store] live update failed:", e.message));
      }, 400);
    };
    const ch = db.channel("site-content");
    TABLES.forEach((table) => ch.on("postgres_changes", { event: "*", schema: "public", table }, refresh));
    ch.subscribe();
  }

  /* ---------------------------------------------------------------------
     Public API
     --------------------------------------------------------------------- */
  /** Admin edits: saved as a draft only. */
  function setDraft(d) {
    // Edited back to exactly the live version? Then there is nothing unsaved.
    if (same(normalize(clone(d)), get())) drop(DRAFT);
    else write(DRAFT, d);
    markPending(true);
    emit("draft");
    pushDraftSoon();
  }

  /** Save button: the draft becomes the live content. Resolves when it is live. */
  async function publish() {
    const d = getDraft();
    if (db && isAdmin) {
      clearTimeout(pushTimer);
      pushTimer = null;
      await pushing.catch(() => {});
      // One database call: rewrites every section's table and clears the draft
      const { error } = await db.rpc("publish", { doc: d });
      if (error) throw error;
    }
    write(PUB, d);
    drop(DRAFT);
    markPending(false);
    emit("published");
  }

  /** "Reset to last saved": throw the draft away. */
  function discardDraft() {
    drop(DRAFT);
    markPending(true); // the database's copy must be cleared too
    emit("draft");
    if (db && isAdmin) {
      clearTimeout(pushTimer);
      pushTimer = null;
      pushing = pushing.then(pushDraftNow, pushDraftNow);
    }
  }

  /** Listen for changes. mode: "published" (the website) or "draft" (admin + preview). */
  function subscribe(fn, mode = "published") {
    listeners[mode].add(fn);
    return () => listeners[mode].delete(fn);
  }

  /** Admin sign-in with the passkey (the admin user's password in Supabase). */
  async function signIn(passkey) {
    if (!db) return { ok: false, reason: "offline" };
    if (!cfg.adminEmail) return { ok: false, reason: "no-email" };
    const { error } = await db.auth.signInWithPassword({ email: cfg.adminEmail, password: passkey });
    if (error) {
      const bad = /invalid|credentials/i.test(error.message);
      return { ok: false, reason: bad ? "wrong" : "error", message: error.message };
    }
    const { data: admin, error: e2 } = await db.rpc("is_admin");
    if (e2 || !admin) {
      await db.auth.signOut();
      return { ok: false, reason: "not-admin" };
    }
    isAdmin = true;
    try { await sync(); } catch (e) { console.warn("[store] sync after sign-in failed:", e.message); }
    return { ok: true };
  }
  /** Is there a stored sign-in in this browser tab? (quick check, no network) */
  function hasSession() {
    try { return !!sessionStorage.getItem("portfolio.admin.auth"); } catch (e) { return false; }
  }
  /** Still signed in in this browser tab? (after Preview / Back / reload) */
  async function resume() {
    if (!db) return false;
    try {
      const { data: s } = await db.auth.getSession();
      if (!s || !s.session) return false;
      const { data: admin, error } = await db.rpc("is_admin");
      if (error || !admin) return false;
      isAdmin = true;
      // fetch the latest in the background; the panel updates when it arrives
      sync().catch((e) => console.warn("[store] sync after resume failed:", e.message));
      return true;
    } catch (e) {
      return false;
    }
  }
  async function signOut() {
    clearTimeout(pushTimer);
    pushTimer = null;
    await pushing.catch(() => {});
    isAdmin = false;
    if (db) await db.auth.signOut().catch(() => {});
  }

  // Other tabs (e.g. the admin panel) changed something in this browser
  window.addEventListener("storage", (e) => {
    if (e.key === PUB || e.key === null) emit("published");
    else if (e.key === DRAFT) emit("draft");
  });

  // Every page: fetch the live content, then keep listening for Saves
  if (db) {
    sync().catch((e) => console.warn("[store] using local content, database not reachable:", e.message));
    listen();
  }

  window.PortfolioStore = {
    get, getDraft, hasDraft, setDraft, publish, discardDraft, subscribe,
    signIn, signOut, resume, hasSession,
    connected: !!db,
    adminEmailSet: !!cfg.adminEmail,
  };
})();
