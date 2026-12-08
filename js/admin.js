/* =========================================================================
   ADMIN PANEL  (open with /adm)
   Edit every section of the site. Edits are kept as a DRAFT; the website
   only changes when you press Save. "View site" opens a preview that shows
   the draft live, so you can check before saving.

   TEMPORARY SETUP (until the database is connected):
   • Content is saved in this browser's localStorage.
   • The passkey is chosen on first visit and only a salted PBKDF2 hash of
     it is stored (never the passkey itself). This is a client-side gate
     only: real protection arrives with the backend.
   ========================================================================= */
(function () {
  const store = window.PortfolioStore;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const icon = (n, c) => window.pixelIcon(n, c);
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const words = (s) => (String(s).trim().match(/\S+/g) || []).length;
  const isUrl = (u) => /^https?:\/\/\S+\.\S+/i.test(u);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let data = store.getDraft();

  /* ------------------------------------------------------------------
     Toast + status
     ------------------------------------------------------------------ */
  const toastEl = $(".toast");
  let toastTimer;
  function toast(msg) {
    toastEl.innerHTML = `${icon("check")}<span>${esc(msg)}</span>`;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 2200);
  }
  const statusEl = $("#status");
  const saveBtn = $("#save");
  const resetBtn = $("#reset");
  let lastSavedAt = null;

  // Reflect "unsaved changes" in the header, Save button and Reset button
  // Unfinished input in a form (a new item not added yet, a chip not added yet)
  // counts as unsaved too, so the panel is saved as a whole.
  let editors = [];
  const isDirty = () => store.hasDraft() || editors.some((ed) => ed.pending());
  function updateDirty() {
    const dirty = isDirty();
    saveBtn.disabled = !dirty;
    saveBtn.querySelector("span").textContent = dirty ? "Save" : "Saved";
    saveBtn.title = dirty ? "Publish your changes to the website (Ctrl/Cmd + S)" : "Everything is live on the website";
    resetBtn.disabled = !dirty;
    app.classList.toggle("is-dirty", dirty);
    statusEl.textContent = dirty
      ? "Unsaved changes · press Save to publish"
      : lastSavedAt ? `Saved · ${lastSavedAt} · live on the site` : "All changes saved";
  }
  function flashStatus() {
    statusEl.classList.remove("is-flash");
    void statusEl.offsetWidth;
    statusEl.classList.add("is-flash");
  }
  // Every edit: keep it as a draft (the website doesn't change yet)
  function save(msg) {
    store.setDraft(data);
    data = store.getDraft();
    updateDirty();
    updateCounts();
    if (msg) toast(msg);
  }
  // Save button: publish the draft to the website
  let publishing = false;
  async function publish() {
    if (publishing) return false;
    // First bring in anything still sitting in a form
    for (const ed of editors) {
      if (ed.pending() && !ed.commit()) {
        selectTab(ed.tab);
        if (ed.el.reveal) ed.el.reveal();
        ed.form.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        toast("Fill in the highlighted fields, then Save");
        updateDirty();
        return false;
      }
    }
    if (!store.hasDraft()) { updateDirty(); return true; }
    publishing = true;
    saveBtn.disabled = true;
    saveBtn.querySelector("span").textContent = "Saving…";
    try {
      await store.publish();
    } catch (err) {
      console.warn("[admin] save failed:", err && err.message);
      publishing = false;
      updateDirty();
      toast("Couldn't save. Check your connection and try again");
      return false;
    }
    publishing = false;
    data = store.getDraft();
    lastSavedAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    updateDirty();
    flashStatus();
    toast("Changes are good to go!");
    return true;
  }

  /* ------------------------------------------------------------------
     Theme (shared with the website)
     ------------------------------------------------------------------ */
  const themeBtn = $(".theme-toggle");
  const metaTheme = $('meta[name="theme-color"]');
  function applyTheme(theme, animate) {
    const root = document.documentElement;
    if (animate && !reduceMotion) {
      root.classList.add("theme-fade");
      clearTimeout(applyTheme.t);
      applyTheme.t = setTimeout(() => root.classList.remove("theme-fade"), 500);
    }
    root.dataset.theme = theme;
    const dark = theme === "dark";
    themeBtn.setAttribute("aria-pressed", String(dark));
    themeBtn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    if (metaTheme) metaTheme.content = dark ? "#101315" : "#F3F4F4";
  }
  applyTheme(document.documentElement.dataset.theme || "light", false);
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next, true);
    try { localStorage.setItem("theme", next); } catch (e) {}
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "theme" && e.newValue) applyTheme(e.newValue, true);
  });

  /* ------------------------------------------------------------------
     Passkey gate
     ------------------------------------------------------------------ */
  // Signing in happens in Supabase (js/store.js). The session is kept in memory
  // only, so every visit or reload asks for the passkey again.
  try { sessionStorage.removeItem("portfolio.admin.session"); } catch (e) {} // old flag

  const gate = $("#gate");
  const app = $("#app");
  const gateForm = $("#gate-form");
  const pk = $("#pk");
  const pk2 = $("#pk2");
  const gateErr = $("#gate-error");
  let failures = 0, lockedUntil = 0;

  function showGate() {
    $("#gate-title").textContent = "Admin";
    $("#gate-sub").textContent = "Enter your passkey to continue.";
    $("#pk2-wrap").hidden = true;
    pk2.required = false;
    $("#gate-btn-label").textContent = "Unlock";
    $("#gate-note").textContent = !store.connected
      ? "The database can't be reached right now. Check your connection and reload."
      : !store.adminEmailSet ? "Setup needed: add the admin email to js/config.js." : "";
    gateErr.textContent = "";
    pk.value = pk2.value = "";
    setBusy(false);
    app.hidden = true;
    gate.hidden = false;
    setTimeout(() => pk.focus(), 50);
  }
  function setBusy(on) {
    const btn = $(".gate__btn", gateForm);
    btn.disabled = on;
    $("#gate-btn-label").textContent = on ? "Checking…" : "Unlock";
  }
  function openApp() {
    gate.hidden = true;
    app.hidden = false;
    data = store.getDraft();
    renderAll();
    updateDirty();
  }
  function fail(msg) {
    gateErr.textContent = msg;
    gateForm.classList.remove("is-shake");
    void gateForm.offsetWidth;
    gateForm.classList.add("is-shake");
  }

  gateForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = pk.value;
    if (!pass) return fail("Enter your passkey.");
    if (Date.now() < lockedUntil) {
      return fail(`Too many tries. Wait ${Math.ceil((lockedUntil - Date.now()) / 1000)}s.`);
    }
    setBusy(true);
    let res;
    try { res = await store.signIn(pass); } catch (err) { res = { ok: false, reason: "error", message: err.message }; }
    setBusy(false);
    if (res.ok) {
      failures = 0;
      pk.value = "";
      return openApp();
    }
    if (res.reason === "wrong") {
      failures++;
      if (failures >= 5) { lockedUntil = Date.now() + 30000; failures = 0; }
      pk.select();
      return fail("That passkey isn't right.");
    }
    if (res.reason === "no-email") return fail("Setup needed: add the admin email to js/config.js.");
    if (res.reason === "not-admin") return fail("This account isn't allowed to edit. Add it to the admins table.");
    if (res.reason === "offline") return fail("The database can't be reached. Check your connection and reload.");
    console.warn("[admin] sign-in failed:", res.message);
    fail("Couldn't sign in right now. Try again in a moment.");
  });

  // Lock: sign out (after any last database write finishes), then go to the website.
  // replace() so the browser's Back button doesn't land on the locked panel.
  async function lockNow() {
    app.hidden = true;
    await store.signOut();
    location.replace("../");
  }

  // Lock: if there are unsaved changes, ask first
  const lockModal = $("#lock-modal");
  let lastFocus = null;
  function openLockModal() {
    lastFocus = document.activeElement;
    lockModal.hidden = false;
    requestAnimationFrame(() => lockModal.classList.add("is-on"));
    $("#lock-save").focus();
  }
  function closeLockModal() {
    lockModal.classList.remove("is-on");
    lockModal.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $("#lock").addEventListener("click", () => {
    if (isDirty()) openLockModal();
    else lockNow();
  });
  $("#lock-cancel").addEventListener("click", closeLockModal);
  $("#lock-discard").addEventListener("click", () => {
    store.discardDraft();
    data = store.getDraft();
    closeLockModal();
    lockNow();
  });
  $("#lock-save").addEventListener("click", async () => {
    const ok = await publish();
    closeLockModal();
    if (ok) lockNow(); // something still needs filling in: stay open
  });
  lockModal.addEventListener("click", (e) => { if (e.target === lockModal) closeLockModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !lockModal.hidden) closeLockModal();
  });

  /* ------------------------------------------------------------------
     Small form helpers
     ------------------------------------------------------------------ */
  const ICON_CHOICES = ["terminal", "chip", "database", "palette", "spark", "folder", "cap", "medal", "user", "heart", "eye", "mail", "github", "linkedin", "link", "pin"];
  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  function fieldHTML(prefix, f, value) {
    const id = `${prefix}-${f.name}`;
    const v = value == null ? "" : value;
    const req = f.required ? " required" : "";
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
    let control = "";
    if (f.type === "textarea") {
      control = `<textarea class="input" id="${id}" name="${f.name}" rows="${f.rows || 3}"${ph}${req}>${esc(v)}</textarea>`;
    } else if (f.type === "icon") {
      const current = v || f.default || "spark";
      control = `<div class="icon-pick" role="radiogroup" aria-label="${esc(f.label)}">${ICON_CHOICES.map(
        (n) => `<label class="icon-pick__opt" title="${n}">
            <input type="radio" name="${f.name}" value="${n}"${n === current ? " checked" : ""} />
            <span>${icon(n)}</span>
          </label>`
      ).join("")}</div>`;
    } else {
      const val = f.type === "tags" ? (Array.isArray(v) ? v.join(", ") : v) : v;
      control = `<input class="input" id="${id}" name="${f.name}" type="${f.type === "url" ? "url" : "text"}" value="${esc(val)}"${ph}${req} autocomplete="off" />`;
    }
    const preview = f.type === "tags" ? `<ul class="tags tags--preview" data-preview="${f.name}"></ul>` : "";
    const counter = f.words ? `<span class="field__count" data-count="${f.name}"></span>` : "";
    return `<label class="field${f.half ? " field--half" : ""}${f.type === "icon" ? " field--full" : ""}"${f.type === "icon" ? "" : ` for="${id}"`}>
        <span class="field__label">${esc(f.label)}${f.required ? "" : ' <em>optional</em>'}${counter}</span>
        ${control}
        ${f.hint ? `<span class="field__hint">${esc(f.hint)}</span>` : ""}
        ${preview}
        <span class="field__error" data-error="${f.name}"></span>
      </label>`;
  }

  function readForm(form, fields) {
    const out = {};
    fields.forEach((f) => {
      if (f.type === "icon") {
        const c = $(`input[name="${f.name}"]:checked`, form);
        out[f.name] = c ? c.value : f.default || "spark";
      } else {
        const v = form.elements[f.name].value.trim();
        out[f.name] = f.type === "tags" ? v.split(",").map((t) => t.trim()).filter(Boolean) : v;
      }
    });
    return out;
  }

  function validate(form, fields, item) {
    let ok = true;
    fields.forEach((f) => {
      const errEl = $(`[data-error="${f.name}"]`, form);
      if (!errEl) return;
      let msg = "";
      const v = item[f.name];
      if (f.required && (!v || (Array.isArray(v) && !v.length))) msg = "Required";
      else if (f.type === "url" && v && !isUrl(v)) msg = "Use a full link starting with https://";
      errEl.textContent = msg;
      form.elements[f.name] && form.elements[f.name].classList && form.elements[f.name].classList.toggle("is-invalid", !!msg);
      if (msg) ok = false;
    });
    return ok;
  }

  function wireLiveBits(form, fields) {
    fields.forEach((f) => {
      if (f.type === "tags") {
        const input = form.elements[f.name];
        const out = $(`[data-preview="${f.name}"]`, form);
        const list = () => input.value.split(",").map((t) => t.trim()).filter(Boolean);
        const draw = () => {
          out.innerHTML = list().map((t, i) => `<li class="tag">${esc(t)}<button type="button" class="tag__x" data-tag-x="${i}" aria-label="Remove ${esc(t)}">×</button></li>`).join("");
        };
        const set = (tags, trailing) => {
          input.value = tags.join(", ") + (trailing && tags.length ? ", " : "");
          input.dispatchEvent(new Event("input", { bubbles: true }));
        };
        // Enter adds the tag you typed (and lets you type the next one) instead of saving the form
        input.addEventListener("keydown", (e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          set(list(), true);
        });
        out.addEventListener("click", (e) => {
          const x = e.target.closest("[data-tag-x]");
          if (!x) return;
          e.preventDefault();
          const tags = list();
          tags.splice(+x.dataset.tagX, 1);
          set(tags, false);
          input.focus();
        });
        input.addEventListener("input", draw);
        draw();
      }
      // In a form with tags (projects), Enter in the link field doesn't save the form either
      if (f.type === "url" && fields.some((x) => x.type === "tags")) {
        form.elements[f.name].addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
      }
      if (f.words) {
        const input = form.elements[f.name];
        const out = $(`[data-count="${f.name}"]`, form);
        const draw = () => {
          const n = words(input.value);
          out.textContent = `${n} words`;
          out.classList.toggle("is-off", n < f.words[0] || n > f.words[1]);
        };
        input.addEventListener("input", draw);
        draw();
      }
    });
  }

  // Two-step delete/reset: first click asks, second click does it.
  function confirmClick(btn, label, action) {
    if (btn.dataset.armed) {
      clearTimeout(btn._t);
      delete btn.dataset.armed;
      btn.innerHTML = btn._prev; // back to the normal label before acting
      return action();
    }
    btn.dataset.armed = "1";
    const prev = btn.innerHTML;
    btn._prev = prev;
    btn.innerHTML = `<span>${label}</span>`;
    btn._t = setTimeout(() => {
      delete btn.dataset.armed;
      btn.innerHTML = prev;
    }, 3000);
  }

  /* ------------------------------------------------------------------
     Hero
     ------------------------------------------------------------------ */
  function heroPanel() {
    const el = document.createElement("div");
    el.className = "stack";
    const fields = [
      { name: "tagline", label: "Subtitle", placeholder: "Designing calm, precise interfaces that feel effortless.", required: true, hint: "The bold line under your name." },
      { name: "description", label: "Description", type: "textarea", rows: 4, required: true, words: [20, 50], hint: "Aim for 20–50 words." },
    ];
    el.innerHTML = `
      <section class="panel-card">
        <header class="panel-card__head">
          <h2>Hero</h2>
          <p>Edits stay as a draft until you press Save.</p>
        </header>
        <form class="form" novalidate>${fields.map((f) => fieldHTML("hero", f, data.profile[f.name])).join("")}</form>
      </section>`;
    const form = $("form", el);
    wireLiveBits(form, fields);
    let t;
    form.addEventListener("input", () => {
      clearTimeout(t);
      statusEl.textContent = "Unsaved changes · press Save to publish";
      t = setTimeout(() => {
        const v = readForm(form, fields);
        data.profile = { ...data.profile, ...v };
        save();
      }, 350);
    });
    form.addEventListener("submit", (e) => e.preventDefault());
    const flush = () => {
      if (!t) return true;
      clearTimeout(t);
      t = null;
      data.profile = { ...data.profile, ...readForm(form, fields) };
      save();
      return true;
    };
    editors.push({ tab: "hero", el, form, pending: () => false, commit: () => true, flush });
    return el;
  }

  /* ------------------------------------------------------------------
     Current status (the tag at the top of the site)
     ------------------------------------------------------------------ */
  function statusPanel() {
    const el = document.createElement("div");
    el.className = "stack";
    const fields = [
      { name: "date", label: "Date", placeholder: "e.g. Since Mar 2026", hint: "Shown as a small tag next to “Currently at:”. Optional." },
      { name: "title", label: "Title", placeholder: "Company name", hint: "Shown in bold, on its own line." },
      { name: "subtitle", label: "Subtitle", placeholder: "Your role" },
    ];
    el.innerHTML = `
      <section class="panel-card">
        <header class="panel-card__head">
          <h2>Current status</h2>
          <p>What you're doing right now. The tag at the top of the site reads “Currently at:” with the Date tag, then <strong>Title</strong> and Subtitle on their own lines. Leave Title and Subtitle empty to show “${esc(data.profile.status || "Open to opportunities")}” instead. Edits stay as a draft until you press Save.</p>
        </header>
        <form class="form" novalidate>${fields.map((f) => fieldHTML("status", f, (data.current || {})[f.name])).join("")}</form>
      </section>`;
    const form = $("form", el);
    const take = () => { data.current = { ...(data.current || {}), ...readForm(form, fields) }; save(); };
    let t;
    form.addEventListener("input", () => {
      clearTimeout(t);
      statusEl.textContent = "Unsaved changes · press Save to publish";
      t = setTimeout(() => { t = null; take(); }, 350);
    });
    form.addEventListener("submit", (e) => e.preventDefault());
    const flush = () => {
      if (!t) return true;
      clearTimeout(t);
      t = null;
      take();
      return true;
    };
    editors.push({ tab: "status", el, form, pending: () => false, commit: () => true, flush });
    // Saved in another tab: show it, unless you're typing here
    el.refresh = () => {
      if (t || form.contains(document.activeElement)) return;
      fields.forEach((f) => { form.elements[f.name].value = (data.current || {})[f.name] || ""; });
    };
    return el;
  }

  /* ------------------------------------------------------------------
     Marquee
     ------------------------------------------------------------------ */
  function marqueePanel() {
    const el = document.createElement("div");
    el.className = "stack";
    const list = () => [...(data.marquee.stack || []), ...(data.marquee.other || [])];
    const setList = (items) => { data.marquee = { stack: items, other: [] }; };

    el.innerHTML = `
      <section class="panel-card">
        <header class="panel-card__head">
          <h2>Marquee skill list</h2>
          <p>One scrolling row. Drag a chip to reorder it. Edits stay as a draft until you press Save.</p>
        </header>
        <form class="chip-add" novalidate>
          <input class="input" name="chip" placeholder="Add a skill, e.g. Docker" autocomplete="off" />
          <button class="btn btn--primary btn--sm" type="submit">${icon("plus")}<span>Add</span></button>
        </form>
        <p class="field__hint">Tip: paste several at once, separated by commas.</p>
        <ul class="chips" aria-label="Marquee items"></ul>
      </section>`;
    const ul = $(".chips", el);
    const draw = () => {
      const items = list();
      ul.innerHTML = items.length
        ? items.map((t, i) => `<li class="chip" draggable="true" data-i="${i}"><span>${esc(t)}</span>
            <button type="button" class="chip__x" data-del="${i}" aria-label="Remove ${esc(t)}">${icon("close")}</button></li>`).join("")
        : `<li class="empty-line">No items yet.</li>`;
    };
    draw();

    const chipForm = $(".chip-add", el);
    const chipInput = chipForm.elements.chip;
    const typed = () => chipInput.value.split(",").map((t) => t.trim()).filter(Boolean);
    function addChips(quiet) {
      const add = typed();
      if (!add.length) return;
      setList([...list(), ...add]);
      chipInput.value = "";
      save(quiet ? "" : add.length > 1 ? `${add.length} items added` : `"${add[0]}" added`);
      draw();
    }
    chipForm.addEventListener("submit", (e) => { e.preventDefault(); addChips(); });
    chipInput.addEventListener("input", updateDirty);
    editors.push({ tab: "marquee", el, form: chipForm, pending: () => typed().length > 0, commit: () => { addChips(true); return true; }, flush: () => { addChips(true); return true; } });
    ul.addEventListener("click", (e) => {
      const b = e.target.closest("[data-del]");
      if (!b) return;
      const items = list();
      const [gone] = items.splice(+b.dataset.del, 1);
      setList(items);
      save(`"${gone}" removed`);
      draw();
    });
    // drag to reorder
    let from = null;
    ul.addEventListener("dragstart", (e) => {
      const li = e.target.closest(".chip");
      if (!li) return;
      from = +li.dataset.i;
      li.classList.add("is-dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    ul.addEventListener("dragover", (e) => { if (from != null) e.preventDefault(); });
    ul.addEventListener("drop", (e) => {
      e.preventDefault();
      const li = e.target.closest(".chip");
      if (from == null || !li) return;
      const to = +li.dataset.i;
      const items = list();
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      setList(items);
      save();
      draw();
    });
    ul.addEventListener("dragend", () => { from = null; draw(); });
    return el;
  }

  /* ------------------------------------------------------------------
     Collections (skills, projects, certifications, education)
     ------------------------------------------------------------------ */
  const LINK_FIELD = { name: "link", label: "Link", type: "url", placeholder: "https://github.com/…", half: true };
  const COLLECTIONS = {
    skills: {
      singular: "skill", plural: "Skills", newestFirst: true,
      fields: [
        { name: "title", label: "Title", placeholder: "Frontend Development", required: true },
        { name: "subtitle", label: "Subtitle", type: "textarea", rows: 2, placeholder: "One line on what you do with it.", required: true },
        { name: "icon", label: "Pixel icon", type: "icon", default: "spark" },
      ],
      meta: (s) => `<span class="row__icon">${icon(s.icon || "spark")}</span>`,
    },
    projects: {
      singular: "project", plural: "Projects", newestFirst: true, numPrefix: "P",
      fields: [
        { name: "title", label: "Title", placeholder: "Project title", required: true },
        { name: "subtitle", label: "Subtitle", type: "textarea", rows: 2, placeholder: "A one-to-two line summary.", required: true },
        { name: "tags", label: "Tags", type: "tags", placeholder: "React, Node.js, MongoDB", half: true, hint: "Press Enter (or type a comma) after each tag." },
        LINK_FIELD,
      ],
    },
    creativeProjects: {
      singular: "creative project", plural: "Creative projects", newestFirst: true, numPrefix: "C",
      fields: [
        { name: "title", label: "Title", placeholder: "Creative project", required: true },
        { name: "subtitle", label: "Subtitle", type: "textarea", rows: 2, placeholder: "What it is and why you made it.", required: true },
        { name: "tags", label: "Tags", type: "tags", placeholder: "Figma, Illustration", half: true, hint: "Press Enter (or type a comma) after each tag." },
        LINK_FIELD,
      ],
    },
    certifications: {
      singular: "certification", plural: "Certifications", newestFirst: true,
      fields: [
        { name: "title", label: "Title", placeholder: "Certificate title", required: true },
        { name: "subtitle", label: "Subtitle", placeholder: "Issuer · Month Year", required: true },
        { name: "link", label: "Google Drive link (for “View”)", type: "url", placeholder: "https://drive.google.com/…", hint: "Set sharing to “Anyone with the link can view”." },
      ],
    },
    education: {
      singular: "education entry", plural: "Education", newestFirst: true,
      note: "The top one is the latest: shown first on the site (left, or top on phones).",
      fields: [
        { name: "period", label: "Year range", placeholder: "2022 — 2026", required: true, half: true },
        { name: "title", label: "Title", placeholder: "B.Tech in Computer Science", required: true, half: true },
        { name: "school", label: "School / university", placeholder: "University name", required: true, half: true },
        { name: "location", label: "City, Country", placeholder: "Hyderabad, India", half: true },
        { name: "note", label: "Description", type: "textarea", rows: 2, placeholder: "Coursework, grade or a highlight." },
      ],
    },
    links: {
      singular: "link", plural: "Links", newestFirst: false,
      note: "Buttons in the Connect section and icons in the hero, in this order.",
      fields: [
        { name: "title", label: "Button text", placeholder: "LinkedIn", required: true, half: true },
        { name: "link", label: "Link", type: "url", placeholder: "https://linkedin.com/in/…", required: true, half: true },
        { name: "icon", label: "Pixel icon", type: "icon", default: "link" },
      ],
      meta: (l) => `<span class="row__icon">${icon(l.icon || "link")}</span>`,
    },
  };

  const TAB_OF = { skills: "skills", projects: "work", creativeProjects: "work", certifications: "certifications", education: "education", links: "connect" };
  function collectionEditor(key) {
    const cfg = COLLECTIONS[key];
    let editing = null; // array index being edited
    const el = document.createElement("div");
    el.className = "stack";
    el.innerHTML = `
      <section class="panel-card">
        <header class="panel-card__head">
          <h2 data-form-title></h2>
          <p>${cfg.note || (cfg.newestFirst ? "New items appear first on the site." : "Shown oldest → newest; the last one is highlighted as the latest.")} Edits stay as a draft until you press Save.</p>
        </header>
        <form class="form" novalidate></form>
      </section>
      <section class="panel-card">
        <header class="panel-card__head panel-card__head--row">
          <h2>${esc(cfg.plural)} <span class="count" data-list-count></span></h2>
          <p>In the order shown on the site. Drag <span class="hint-grip">${icon("grip")}</span> to reorder.</p>
        </header>
        <ol class="rows"></ol>
      </section>`;
    const form = $("form", el);
    const rows = $(".rows", el);
    const arr = () => data[key];
    // display order ↔ array index
    const order = () => {
      const idx = arr().map((_, i) => i);
      return cfg.newestFirst ? idx.reverse() : idx;
    };

    // The item's fields in the same shape readForm() gives, to compare with the form
    const shape = (it) => {
      const out = {};
      cfg.fields.forEach((f) => {
        const v = it[f.name];
        if (f.type === "icon") out[f.name] = v || f.default || "spark";
        else if (f.type === "tags") out[f.name] = Array.isArray(v) ? v : v ? String(v).split(",").map((t) => t.trim()).filter(Boolean) : [];
        else out[f.name] = v == null ? "" : String(v).trim();
      });
      return out;
    };
    // Write form values onto an item, dropping emptied optional fields
    const applyTo = (target, item) => {
      const out = { ...target };
      cfg.fields.forEach((f) => {
        const v = item[f.name];
        if (v === "" || (Array.isArray(v) && !v.length && f.name !== "tags")) delete out[f.name];
        else out[f.name] = v;
      });
      return out;
    };
    const quietValid = (item) => cfg.fields.every((f) => {
      const v = item[f.name];
      if (f.required && (!v || (Array.isArray(v) && !v.length))) return false;
      return !(f.type === "url" && v && !isUrl(v));
    });
    let emptyForm = "";   // add mode: what an untouched form reads as
    let snapshot = null;  // edit mode: the item as it was when editing began
    function pending() {
      if (!form.isConnected && !el.isConnected) return false;
      const now = JSON.stringify(readForm(form, cfg.fields));
      if (editing == null) return now !== emptyForm;
      const it = arr()[editing];
      return !!it && now !== JSON.stringify(shape(it));
    }
    function commit(quiet) {
      if (!pending()) {
        if (editing != null) { editing = null; snapshot = null; drawForm(); drawRows(); }
        return true;
      }
      const item = readForm(form, cfg.fields);
      if (!validate(form, cfg.fields, item)) return false;
      if (editing != null) {
        arr()[editing] = applyTo(arr()[editing], item);
        editing = null;
        snapshot = null;
        save(quiet ? "" : `${cap(cfg.singular)} updated`);
      } else {
        arr().push(applyTo({}, item));
        save(quiet ? "" : `${cap(cfg.singular)} added`);
      }
      drawForm();
      drawRows();
      return true;
    }
    // Put what's in the form into the draft without closing it (for Preview)
    function flush() {
      if (!pending()) return true;
      const item = readForm(form, cfg.fields);
      if (!quietValid(item)) return false; // unfinished: can't be shown yet
      if (editing == null) return commit(true);
      clearTimeout(liveT);
      arr()[editing] = applyTo(arr()[editing], item);
      save();
      drawRows();
      return true;
    }
    editors.push({ tab: TAB_OF[key], el, form, pending, commit: () => commit(true), flush });

    function drawForm() {
      const item = editing != null ? arr()[editing] : {};
      $("[data-form-title]", el).textContent = editing != null ? `Edit ${cfg.singular}` : `Add new ${cfg.singular}`;
      form.innerHTML = `${cfg.fields.map((f) => fieldHTML(key, f, item[f.name])).join("")}
        <div class="form__actions">
          <button class="btn btn--primary" type="submit">${icon(editing != null ? "check" : "plus")}<span>${editing != null ? "Done" : `Add ${cfg.singular}`}</span></button>
          ${editing != null ? `<button class="btn btn--ghost" type="button" data-cancel>Cancel</button>` : ""}
        </div>`;
      wireLiveBits(form, cfg.fields);
      el.classList.toggle("is-editing", editing != null);
      if (editing == null) emptyForm = JSON.stringify(readForm(form, cfg.fields));
      updateDirty();
    }

    function drawRows() {
      const ord = order();
      $("[data-list-count]", el).textContent = ord.length;
      rows.innerHTML = ord.length
        ? ord.map((ai, pos) => {
            const it = arr()[ai];
            const sub = key === "education"
              ? [it.period, [it.school, it.location].filter(Boolean).join(", ")].filter(Boolean).join(" · ")
              : it.subtitle || "";
            const tags = (it.tags || []).map((t) => `<li class="tag">${esc(t)}</li>`).join("");
            const extras = [
              it.link ? `<a class="row__link" href="${esc(it.link)}" target="_blank" rel="noopener">${icon("arrowUpRight", "i-sm")}<span>Link</span></a>` : "",
              key === "education" && pos === 0 ? `<span class="row__badge">Latest</span>` : "",
              (key.toLowerCase().includes("projects") || key === "certifications") && pos >= 3 ? `<span class="row__badge row__badge--soft">Under “View all”</span>` : "",
            ].join("");
            return `<li class="row${editing === ai ? " is-editing" : ""}" data-ai="${ai}">
              <button type="button" class="icon-btn row__drag" data-drag aria-label="Drag to reorder" title="Drag to reorder">${icon("grip")}</button>
              <span class="row__num">${cfg.numPrefix ? cfg.numPrefix + "—" : ""}${pad(pos + 1)}</span>
              ${cfg.meta ? cfg.meta(it) : ""}
              <div class="row__body">
                <p class="row__title">${esc(it.title || "(untitled)")}</p>
                ${sub ? `<p class="row__sub">${esc(sub)}</p>` : ""}
                ${tags || extras ? `<div class="row__extras">${tags ? `<ul class="tags">${tags}</ul>` : ""}${extras}</div>` : ""}
              </div>
              <div class="row__actions">
                <button type="button" class="icon-btn" data-act="up" aria-label="Move up"${pos === 0 ? " disabled" : ""}>${icon("arrowUp")}</button>
                <button type="button" class="icon-btn" data-act="down" aria-label="Move down"${pos === ord.length - 1 ? " disabled" : ""}>${icon("arrowDown")}</button>
                <button type="button" class="icon-btn" data-act="edit" aria-label="Edit">${icon("pencil")}</button>
                <button type="button" class="icon-btn icon-btn--danger" data-act="del" aria-label="Delete">${icon("trash")}</button>
              </div>
            </li>`;
          }).join("")
        : `<li class="empty-line">Nothing here yet. Add the first one above.</li>`;
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      commit(false);
    });
    // Like Hero: while editing an item, changes go into the draft as you type
    let liveT;
    form.addEventListener("input", () => {
      updateDirty();
      if (editing == null) return;
      clearTimeout(liveT);
      liveT = setTimeout(() => {
        if (editing == null || !pending()) return;
        const item = readForm(form, cfg.fields);
        if (!quietValid(item)) return; // incomplete: Save will point at it
        arr()[editing] = applyTo(arr()[editing], item);
        save();
        drawRows();
      }, 350);
    });
    form.addEventListener("click", (e) => {
      if (!e.target.closest("[data-cancel]")) return;
      clearTimeout(liveT);
      // put the item back the way it was before this edit
      if (snapshot && editing != null && arr()[editing]) { arr()[editing] = snapshot; save(); }
      editing = null;
      snapshot = null;
      drawForm();
      drawRows();
    });

    // Drag a row by its handle to change the order (mouse and touch)
    let drag = null;
    rows.addEventListener("pointerdown", (e) => {
      const h = e.target.closest("[data-drag]");
      if (!h || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      const row = h.closest(".row");
      drag = { row, h, id: e.pointerId, before: [...rows.children].map((li) => li.dataset.ai).join() };
      row.classList.add("is-dragging");
      rows.classList.add("is-sorting");
      try { h.setPointerCapture(e.pointerId); } catch (_) {}
    });
    rows.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const y = e.clientY;
      const others = [...rows.children].filter((li) => li !== drag.row);
      const next = others.find((li) => { const r = li.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (next) { if (drag.row.nextElementSibling !== next) rows.insertBefore(drag.row, next); }
      else if (rows.lastElementChild !== drag.row) rows.appendChild(drag.row);
      // scroll the page when dragging near the top or bottom edge
      if (y < 70) window.scrollBy(0, -12); else if (y > window.innerHeight - 70) window.scrollBy(0, 12);
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { row, before } = drag;
      drag = null;
      row.classList.remove("is-dragging");
      rows.classList.remove("is-sorting");
      const shown = [...rows.children].map((li) => li.dataset.ai);
      if (shown.join() === before) return;
      const old = arr().slice();
      const inView = shown.map((ai) => old[+ai]); // the new order, as shown on the site
      const next = cfg.newestFirst ? inView.reverse() : inView;
      if (editing != null) editing = next.indexOf(old[editing]);
      data[key] = next;
      save();
      drawRows();
    };
    rows.addEventListener("pointerup", endDrag);
    rows.addEventListener("pointercancel", endDrag);

    rows.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const ai = +b.closest(".row").dataset.ai;
      const ord = order();
      const pos = ord.indexOf(ai);
      const act = b.dataset.act;
      if (act === "up" || act === "down") {
        const other = ord[pos + (act === "up" ? -1 : 1)];
        if (other == null) return;
        const a = arr();
        [a[ai], a[other]] = [a[other], a[ai]];
        if (editing === ai) editing = other; else if (editing === other) editing = ai;
        save();
        drawRows();
        const moved = $(`.row[data-ai="${other}"] [data-act="${act}"]`, rows);
        if (moved && !moved.disabled) moved.focus();
      } else if (act === "edit") {
        clearTimeout(liveT);
        editing = ai;
        snapshot = JSON.parse(JSON.stringify(arr()[ai]));
        drawForm();
        drawRows();
        form.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        setTimeout(() => form.elements[cfg.fields[0].name].focus(), 300);
      } else if (act === "del") {
        confirmClick(b, "Delete?", () => {
          const [gone] = arr().splice(ai, 1);
          if (editing === ai) { editing = null; snapshot = null; }
          else if (editing != null && editing > ai) editing--;
          save(`“${gone.title || cfg.singular}” deleted`);
          drawForm();
          drawRows();
        });
      }
    });

    drawForm();
    drawRows();
    el.refresh = () => { if (editing != null && editing >= arr().length) { editing = null; snapshot = null; } drawRows(); };
    return el;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* Selected work: Projects | Creative projects */
  function workPanel() {
    const el = document.createElement("div");
    el.className = "stack";
    el.innerHTML = `
      <div class="work-switch">
        <div class="switch" role="tablist" aria-label="Project type" data-active="projects">
          <span class="switch__knob" aria-hidden="true"></span>
          <button class="switch__opt is-active" role="tab" aria-selected="true" data-sub="projects">Projects</button>
          <button class="switch__opt" role="tab" aria-selected="false" data-sub="creative" tabindex="-1">Creative Projects</button>
        </div>
      </div>`;
    const p1 = collectionEditor("projects");
    const p2 = collectionEditor("creativeProjects");
    p2.hidden = true;
    el.append(p1, p2);
    const sw = $(".switch", el);
    const opts = $$(".switch__opt", sw);
    opts.forEach((o, i) => {
      o.addEventListener("click", () => pick(o));
      o.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); pick(opts[1 - i], true); }
      });
    });
    function pick(o, focus) {
      const sub = o.dataset.sub;
      sw.dataset.active = sub;
      opts.forEach((x) => {
        const on = x === o;
        x.classList.toggle("is-active", on);
        x.setAttribute("aria-selected", String(on));
        x.tabIndex = on ? 0 : -1;
      });
      p1.hidden = sub !== "projects";
      p2.hidden = sub === "projects";
      if (focus) o.focus();
    }
    p1.reveal = () => pick(opts[0]);
    p2.reveal = () => pick(opts[1]);
    el.refresh = () => { p1.refresh(); p2.refresh(); };
    return el;
  }

  /* Connect: the email address + link buttons (GitHub, LinkedIn, …) */
  function connectPanel() {
    const el = document.createElement("div");
    el.className = "stack";
    el.innerHTML = `
      <section class="panel-card">
        <header class="panel-card__head">
          <h2>Email</h2>
          <p>Shown in the Connect section, copied by “Copy email”, and opened by the email buttons (Gmail). Leave it empty to hide them.</p>
        </header>
        <form class="form" novalidate>
          <label class="field" for="connect-email">
            <span class="field__label">Email address</span>
            <input class="input" id="connect-email" name="email" type="email" value="${esc(data.profile.email || "")}" placeholder="you@example.com" autocomplete="off" />
            <span class="field__error" data-error="email"></span>
          </label>
        </form>
      </section>`;
    const form = $("form", el);
    const input = form.elements.email;
    const errEl = $('[data-error="email"]', form);
    const typed = () => input.value.trim();
    const check = (show) => {
      const ok = !typed() || isEmail(typed());
      if (show || ok) { errEl.textContent = ok ? "" : "Enter a full email address, like name@gmail.com"; input.classList.toggle("is-invalid", !ok); }
      return ok;
    };
    const take = () => { data.profile = { ...data.profile, email: typed() }; save(); };
    let t;
    input.addEventListener("input", () => {
      clearTimeout(t);
      updateDirty();
      t = setTimeout(() => { t = null; if (check(false) && typed() !== (data.profile.email || "")) take(); }, 350);
    });
    input.addEventListener("blur", () => check(true));
    form.addEventListener("submit", (e) => e.preventDefault());
    const pending = () => el.isConnected && typed() !== (data.profile.email || "");
    const commit = () => { clearTimeout(t); t = null; if (!check(true)) return false; if (pending()) take(); return true; };
    editors.push({ tab: "connect", el, form, pending, commit, flush: () => { if (check(false) && pending()) take(); return true; } });

    const links = collectionEditor("links");
    el.appendChild(links);
    el.refresh = () => {
      if (document.activeElement !== input && !pending()) input.value = data.profile.email || "";
      links.refresh();
    };
    return el;
  }

  /* ------------------------------------------------------------------
     Tabs
     ------------------------------------------------------------------ */
  const SECTIONS = [
    { id: "hero", label: "Hero", build: heroPanel },
    { id: "status", label: "Current Status", build: statusPanel },
    { id: "marquee", label: "Marquee", build: marqueePanel, count: () => data.marquee.stack.length + data.marquee.other.length },
    { id: "skills", label: "Skills", build: () => collectionEditor("skills"), count: () => data.skills.length },
    { id: "work", label: "Selected work", build: workPanel, count: () => data.projects.length + data.creativeProjects.length },
    { id: "certifications", label: "Certifications", build: () => collectionEditor("certifications"), count: () => data.certifications.length },
    { id: "education", label: "Education", build: () => collectionEditor("education"), count: () => data.education.length },
    { id: "connect", label: "Connect", build: connectPanel, count: () => data.links.length },
  ];
  const tabsEl = $("#tabs");
  const panelsEl = $("#panels");
  const TAB_KEY = "portfolio.admin.tab";
  let built = {};

  function renderAll() {
    built = {};
    editors = [];
    tabsEl.innerHTML = SECTIONS.map(
      (s) => `<button class="tab" role="tab" id="tab-${s.id}" aria-controls="pane-${s.id}" aria-selected="false" tabindex="-1" data-tab="${s.id}">
          <span>${s.label}</span>${s.count ? `<span class="tab__count" data-count-for="${s.id}"></span>` : ""}
        </button>`
    ).join("");
    panelsEl.innerHTML = SECTIONS.map(
      (s) => `<section class="pane" id="pane-${s.id}" role="tabpanel" aria-labelledby="tab-${s.id}" hidden></section>`
    ).join("");
    window.hydratePixelIcons();
    updateCounts();
    const last = sessionStorage.getItem(TAB_KEY);
    selectTab(SECTIONS.some((s) => s.id === last) ? last : "hero");
  }

  function selectTab(id, focus) {
    $$(".tab", tabsEl).forEach((t) => {
      const on = t.dataset.tab === id;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
      if (on) t.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    $$(".pane", panelsEl).forEach((p) => (p.hidden = p.id !== `pane-${id}`));
    const pane = $(`#pane-${id}`);
    if (!built[id]) {
      built[id] = SECTIONS.find((s) => s.id === id).build();
      pane.appendChild(built[id]);
    }
    sessionStorage.setItem(TAB_KEY, id);
  }

  tabsEl.addEventListener("click", (e) => {
    const t = e.target.closest(".tab");
    if (t) selectTab(t.dataset.tab);
  });
  tabsEl.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const ids = SECTIONS.map((s) => s.id);
    const cur = ids.indexOf(sessionStorage.getItem(TAB_KEY));
    const next = ids[(cur + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
    e.preventDefault();
    selectTab(next, true);
  });

  function updateCounts() {
    SECTIONS.forEach((s) => {
      const el = s.count && $(`[data-count-for="${s.id}"]`, tabsEl);
      if (el) el.textContent = s.count();
    });
  }

  /* Another admin tab saved something: pick it up (lists only; never
     overwrite a field you're typing in) */
  store.subscribe((d) => {
    data = d;
    updateCounts();
    updateDirty();
    Object.values(built).forEach((b) => b.refresh && b.refresh());
  }, "draft");

  /* ------------------------------------------------------------------
     Footer actions
     ------------------------------------------------------------------ */
  saveBtn.addEventListener("click", publish);
  // Ctrl/Cmd + S saves too
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && !app.hidden) {
      e.preventDefault();
      publish();
    }
  });
  // Don't lose unsaved work by closing the tab
  window.addEventListener("beforeunload", (e) => {
    if (!app.hidden && editors.some((ed) => ed.pending())) { e.preventDefault(); e.returnValue = ""; }
  });

  resetBtn.addEventListener("click", (e) => {
    confirmClick(e.currentTarget, "Click again to discard changes", () => {
      store.discardDraft();
      data = store.getDraft();
      renderAll();
      updateDirty();
      toast("Back to the last saved version");
    });
  });

  // Update Resume: store a Google Drive link (the site turns it into a download)
  const resumeModal = $("#resume-modal");
  const resumeForm = $(".resume-form", resumeModal);
  const resumeInput = $("#resume-url");
  const resumeErr = $('[data-error="url"]', resumeModal);
  const isDriveLink = (u) => /^https:\/\/(drive|docs)\.google\.com\/(file\/d\/|document\/d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=)[\w-]{20,}/.test(u);
  let resumeFocus = null;
  function openResumeModal() {
    resumeFocus = document.activeElement;
    const cur = (data.profile && data.profile.resume) || "";
    resumeInput.value = cur;
    resumeErr.textContent = "";
    resumeInput.classList.remove("is-invalid");
    $("#resume-open").hidden = !cur;
    $("#resume-open").href = cur || "#";
    $("#resume-remove").hidden = !cur;
    resumeModal.hidden = false;
    requestAnimationFrame(() => resumeModal.classList.add("is-on"));
    resumeInput.focus();
  }
  function closeResumeModal() {
    resumeModal.classList.remove("is-on");
    resumeModal.hidden = true;
    if (resumeFocus && resumeFocus.focus) resumeFocus.focus();
  }
  function setResume(url, msg) {
    data.profile = { ...data.profile, resume: url };
    save(msg);
    closeResumeModal();
  }
  $("#resume").addEventListener("click", openResumeModal);
  $("#resume-cancel").addEventListener("click", closeResumeModal);
  $("#resume-remove").addEventListener("click", () => setResume("", "Resume removed · press Save to publish"));
  resumeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const url = resumeInput.value.trim();
    if (!url) { setResume("", "Resume removed · press Save to publish"); return; }
    if (!isDriveLink(url)) {
      resumeErr.textContent = "Paste a Google Drive file link, like https://drive.google.com/file/d/…/view";
      resumeInput.classList.add("is-invalid");
      return;
    }
    setResume(url, "Resume updated · press Save to publish");
  });
  resumeInput.addEventListener("input", () => { resumeErr.textContent = ""; resumeInput.classList.remove("is-invalid"); });
  resumeModal.addEventListener("click", (e) => { if (e.target === resumeModal) closeResumeModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !resumeModal.hidden) closeResumeModal();
  });

  // Preview: first put everything typed so far into the draft, so it shows
  $("#preview-link").addEventListener("click", () => {
    editors.forEach((ed) => { try { ed.flush && ed.flush(); } catch (e) {} });
    updateDirty();
  });

  /* ------------------------------------------------------------------
     Start
     ------------------------------------------------------------------ */
  const p = data.profile || {};
  $$("[data-initials]").forEach((el) => (el.textContent = p.initials || "SR"));
  window.hydratePixelIcons();
  // Already signed in in this tab (back from Preview, reload)? Then don't flash
  // the passkey screen while that is confirmed: stay blank for that moment.
  if (store.connected && store.hasSession()) {
    gate.hidden = true;
    app.hidden = true;
    store.resume().then((ok) => (ok ? openApp() : showGate()));
  } else {
    showGate();
  }
})();
