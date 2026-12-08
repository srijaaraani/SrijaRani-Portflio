/* =========================================================================
   MAIN — renders content, smooth scroll, nav, tabs, parallax, marquee
   ========================================================================= */
(function () {
  const store = window.PortfolioStore;
  // "?preview" (the admin's "View site") shows unsaved admin edits; otherwise only saved content
  const preview = new URLSearchParams(location.search).has("preview");
  let data = store ? (preview ? store.getDraft() : store.get()) : window.PORTFOLIO || {};
  let p = data.profile || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const icon = (n, c) => window.pixelIcon(n, c);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // A reload (pull-to-refresh, Ctrl+R) always starts at the hero: the browser must not
  // restore the old scroll position, and a leftover #section is dropped from the address.
  // Back/Forward still returns you to where you were (saved on leaving, restored in Start).
  const navType = ((performance.getEntriesByType && performance.getEntriesByType("navigation")[0]) || {}).type;
  const SCROLL_KEY = "portfolio.scroll:" + location.pathname + location.search;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  if (navType === "reload") {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    window.scrollTo(0, 0);
  }
  window.addEventListener("pagehide", () => {
    try { sessionStorage.setItem(SCROLL_KEY, String(Math.round(window.scrollY))); } catch (_) {}
  });

  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const safeUrl = (u) => (u && /^(https?:|mailto:)/i.test(u) ? u : "");
  // Email buttons open Gmail's compose window with the address filled in
  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || "");
  const gmailTo = (e) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(e)}`;
  const contactEmail = () => (isEmail(p.email) ? p.email.trim() : "");
  // Resume: the Google Drive link itself (opens the file in Drive, where visitors can download it)
  const resumeHref = (u) => {
    const url = String(u || "").trim();
    return /^https:\/\/(drive|docs)\.google\.com\//.test(url) ? url : "";
  };

  /* ------------------------------------------------------------------
     1–2. Render all content (runs on load, and again whenever the
     admin panel saves — see "Live updates" near the end)
     ------------------------------------------------------------------ */
  function renderContent() {
  p = data.profile || {};
  const fullName = [p.firstName, p.lastName].filter(Boolean).join(" ");
  const binds = { ...p, fullName };
  $$("[data-bind]").forEach((el) => {
    const v = binds[el.dataset.bind];
    if (v != null) el.textContent = v;
  });
  $$("[data-initials]").forEach((el) => (el.textContent = p.initials || ""));
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
  // Connect: email + link buttons (edited in the admin panel's Connect tab)
  const email = contactEmail();
  const links = (data.links || []).filter((l) => safeUrl(l.link));
  const ext = `target="_blank" rel="noopener noreferrer"`;
  $('[data-render="hero-links"]').innerHTML =
    links.map((l) => `<a class="btn btn--icon" href="${esc(l.link)}" ${ext} aria-label="${esc(l.title || "Link")}">${icon(l.icon || "link")}</a>`).join("") +
    (email ? `<a class="btn btn--icon" href="${esc(gmailTo(email))}" ${ext} aria-label="Send me an email">${icon("mail")}</a>` : "");
  $('[data-render="connect-links"]').innerHTML =
    (email ? `<a class="btn btn--primary" href="${esc(gmailTo(email))}" ${ext}>${icon("mail")}<span>Send an email</span></a>` : "") +
    links.map((l) => `<a class="btn btn--ghost" href="${esc(l.link)}" ${ext}>${icon(l.icon || "link")}<span>${esc(l.title || "Link")}</span>${icon("arrowUpRight", "i-sm")}</a>`).join("");
  const addr = $(".connect__address");
  addr.textContent = email;
  addr.href = email ? gmailTo(email) : "#";
  $(".connect__email").hidden = !email;
  // Current status tag: "Currently at: [date]" / Title (bold) / subtitle (falls back to "Open to opportunities")
  const cur = data.current || {};
  const curDate = (cur.date || "").trim();
  const curTitle = (cur.title || "").trim(), curSub = (cur.subtitle || "").trim();
  const hasCur = !!(curTitle || curSub);
  $(".eyebrow--status").classList.toggle("is-rich", hasCur);
  $('[data-render="current-status"]').innerHTML = hasCur
    ? `<span class="status__head"><span class="status__label">Currently at:</span>${curDate ? `<span class="status__date">${esc(curDate)}</span>` : ""}</span>${curTitle ? `<strong class="status__title">${esc(curTitle)}</strong>` : ""}${curSub ? `<span class="status__sub">${esc(curSub)}</span>` : ""}`
    : esc(p.status || "");
  // Resume button: downloads the file set in the admin panel (Update Resume)
  $(".resume-btn").href = resumeHref(p.resume) || "#";
  if (fullName) document.title = `${fullName} — Portfolio`;

  // Split the big name into letters for the intro animation
  const h1 = $(".hero__name");
  h1.setAttribute("aria-label", fullName);
  $$(".split", h1).forEach((el) => {
    const text = el.textContent;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = [...text].map((ch, i) => `<span class="ch" style="--i:${i}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("");
  });
  $$(".hero__name-line--2 .ch").forEach((el, i) => el.style.setProperty("--i", i + 3));

  $('[data-render="skills"]').innerHTML = renderers.skills(newestFirst(data.skills));
  $('[data-render="projects"]').innerHTML = renderers.project(newestFirst(data.projects), "projects");
  $('[data-render="creativeProjects"]').innerHTML = renderers.project(newestFirst(data.creativeProjects), "creative");
  $('[data-render="certifications"]').innerHTML = renderers.certifications(newestFirst(data.certifications));
  $('[data-render="education"]').innerHTML = renderers.education(newestFirst(data.education)); // latest first (left / top)

  // "View all …" under each project grid / the certifications list when there are more than 3
  $$(".more").forEach((m) => m.remove());
  $$(".projects-grid, .cert-list").forEach((grid) => {
    grid.classList.remove("is-expanded");
    const extra = $$(".is-extra", grid).length;
    grid.classList.toggle("has-more", !!extra);
    if (!extra) return;
    const isCerts = grid.classList.contains("cert-list");
    const viewAll = isCerts ? "View all certifications" : "View all projects";
    // The button sits in the grid itself: in the 4th card's spot on wide screens, below the 3 cards on phones
    const wrap = document.createElement(isCerts ? "li" : "div");
    wrap.className = "more";
    wrap.innerHTML = `<button class="btn btn--ghost more__btn" type="button" aria-expanded="false">
        <span class="more__label">${viewAll}</span><span class="more__count">+${extra}</span>${icon("arrowDown")}
      </button>`;
    grid.appendChild(wrap);
    const btn = wrap.querySelector("button");
    btn.addEventListener("click", () => {
      const open = !grid.classList.contains("is-expanded");
      grid.classList.toggle("is-expanded", open);
      btn.setAttribute("aria-expanded", String(open));
      $(".more__label", btn).textContent = open ? "Show fewer" : viewAll;
      $(".more__count", btn).hidden = open;
      if (open) $$(".is-extra", grid).forEach((c) => requestAnimationFrame(() => c.classList.add("is-in")));
      else scrollToTarget(isCerts ? "#certifications" : "#projects");
      window.dispatchEvent(new Event("resize"));
    });
  });

  /* Marquee: one row, every skill + interest together */
  const m = data.marquee || {};
  $$("[data-marquee]").forEach((row) => {
    const items = [...(m.stack || []), ...(m.other || [])];
    row.innerHTML = `<div class="marquee__group">${items
      .map((t) => `<span class="marquee__item">${esc(t)}<span class="marquee__sep" aria-hidden="true">/</span></span>`)
      .join("")}</div>`;
  });

  window.hydratePixelIcons();
  } // end renderContent

  // "University Name, City, Country"
  const placeOf = (e) => [e.school, e.location].filter(Boolean).join(", ") || e.place || "";
  const PROJECTS_SHOWN = 3; // cards visible before "View all projects" / "View all certifications"
  // Newest first: the item added last is shown first.
  const newestFirst = (list) => (list || []).slice().reverse();
  const emptyMsg = (what) => `<p class="empty">No ${what} yet — add some in the admin panel</p>`;

  const renderers = {
    skills: (list) =>
      list.length
        ? list
            .map(
              (s, i) => `
        <article class="card skill reveal" style="--d:${i * 80}ms">
          <div class="skill__top">
            <span class="skill__icon">${icon(s.icon || "spark")}</span>
            <span class="skill__num">${pad(i + 1)}</span>
          </div>
          <h3 class="skill__title">${esc(s.title)}</h3>
          <p class="skill__sub">${esc(s.subtitle)}</p>
        </article>`
            )
            .join("")
        : emptyMsg("skills"),

    project: (list, kind) =>
      list.length
        ? list
            .map((pr, i) => {
              const url = safeUrl(pr.link);
              return `
        <article class="card project reveal${i >= PROJECTS_SHOWN ? " is-extra" : ""}" style="--d:${(i % 2) * 80}ms">
          <div class="project__head">
            <span class="project__num">${kind === "creative" ? "C" : "P"}—${pad(i + 1)}</span>
            ${url ? `<span class="project__go">${icon("arrowUpRight")}</span>` : ""}
          </div>
          <h3 class="project__title">${esc(pr.title)}</h3>
          <p class="project__sub">${esc(pr.subtitle)}</p>
          <ul class="tags" aria-label="Built with">${(pr.tags || []).map((t) => `<li class="tag">${esc(t)}</li>`).join("")}</ul>
          ${url ? `<a class="project__link" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Open ${esc(pr.title)}"></a>` : ""}
        </article>`;
            })
            .join("")
        : emptyMsg(kind === "creative" ? "creative projects" : "projects"),

    certifications: (list) =>
      list.length
        ? list
            .map((c, i) => {
              const url = safeUrl(c.link);
              return `
        <li class="cert reveal${i >= PROJECTS_SHOWN ? " is-extra" : ""}" style="--d:${(i % PROJECTS_SHOWN) * 60}ms">
          <span class="cert__num">${pad(i + 1)}</span>
          <span class="cert__icon">${icon(c.icon || "medal")}</span>
          <div>
            <h3 class="cert__title">${esc(c.title)}</h3>
            <p class="cert__sub">${esc(c.subtitle)}</p>
          </div>
          ${url ? `<a class="btn btn--ghost" href="${esc(url)}" target="_blank" rel="noopener" aria-label="View ${esc(c.title)} certificate">${icon("eye")}<span>View</span></a>` : ""}
        </li>`;
            })
            .join("")
        : `<li>${emptyMsg("certifications")}</li>`,

    education: (list) =>
      (list.length
        ? list
            .map(
              (e, i) => `
        <div class="stop reveal${i === 0 ? " stop--latest" : ""}" style="--d:${i * 120}ms">
          <span class="stop__node" aria-hidden="true"></span>
          <p class="stop__period">${esc(e.period)}</p>
          <div class="card stop__card">
            <h3 class="stop__title">${esc(e.title)}</h3>
            ${placeOf(e) ? `<p class="stop__place">${icon("pin")}<span>${esc(placeOf(e))}</span></p>` : ""}
            ${e.note ? `<p class="stop__note">${esc(e.note)}</p>` : ""}
          </div>
        </div>`
            )
            .join("")
        : emptyMsg("education")),
  };

  renderContent();

  // Any link to another website opens in a new tab (also links added later from the admin panel)
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || !/^https?:$/.test(a.protocol) || a.host === location.host) return;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }, true);

  /* ------------------------------------------------------------------
     3. Smooth scroll (Lenis) with native fallback
     ------------------------------------------------------------------ */
  let lenis = null;
  if (window.Lenis && !reduceMotion) {
    lenis = new window.Lenis({
      lerp: 0.11,          // smooth but responsive: no floaty delay
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.2,
    });
    window.__lenis = lenis;
  }
  const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
  const navH = () => ($(".nav")?.offsetHeight || 60) + 40; // nav height + its top gap + breathing room
  const scrollToTarget = (target) => {
    const el = typeof target === "string" ? $(target) : target;
    const isTop = !el || el.id === "about";
    if (lenis) {
      // An eased glide (not the wheel's lerp, which snaps on long jumps):
      // longer distances take a little longer, so it always feels smooth.
      const dest = isTop ? 0 : el.getBoundingClientRect().top + lenis.scroll - navH();
      const dist = Math.abs(dest - lenis.scroll);
      const duration = Math.min(2.2, Math.max(1.1, 0.9 + dist / 2600));
      lenis.scrollTo(dest, { duration, lerp: 0, easing: easeInOutQuart, lock: true });
    } else {
      const y = isTop ? 0 : el.getBoundingClientRect().top + window.scrollY - navH();
      window.scrollTo({ top: y, behavior: reduceMotion ? "auto" : "smooth" });
    }
  };

  $$("a[data-link]").forEach((a) =>
    a.addEventListener("click", (e) => {
      const hash = a.getAttribute("href");
      if (!hash || !hash.startsWith("#")) return;
      e.preventDefault();
      closeMenu();
      scrollToTarget(hash);
      history.replaceState(null, "", hash === "#about" ? location.pathname : hash);
    })
  );

  // SR logo (fixed, top-left). It no longer scrolls anywhere:
  //  - click / tap: a little bubble points to the back-to-top arrow (only while that arrow is showing)
  //  - press and hold: opens the admin panel (/adm still works too)
  const logo = $(".logo-float");
  const bubble = $(".logo-bubble");
  if (logo && bubble) {
    const HOLD_MS = 650; // how long to hold
    const arrow = $(".to-top");
    let holdTimer = 0, hideTimer = 0;
    let startX = 0, startY = 0, held = false;

    const cancelHold = () => { clearTimeout(holdTimer); holdTimer = 0; };
    const showBubble = () => {
      bubble.textContent = "Click the arrow in the bottom!";
      void bubble.offsetWidth; // let it render once, so the pop-in animates
      bubble.classList.add("is-shown");
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => bubble.classList.remove("is-shown"), 2600);
    };

    logo.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      held = false;
      cancelHold();
      startX = e.clientX; startY = e.clientY;
      try { logo.setPointerCapture(e.pointerId); } catch (_) {}
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        held = true;
        bubble.classList.remove("is-shown");
        location.href = "/adm/";
      }, HOLD_MS);
    });
    logo.addEventListener("pointermove", (e) => {
      if (holdTimer && Math.hypot(e.clientX - startX, e.clientY - startY) > 12) cancelHold();
    });
    ["pointerup", "pointercancel"].forEach((t) => logo.addEventListener(t, cancelHold));
    logo.addEventListener("contextmenu", (e) => e.preventDefault()); // no long-press menu on phones

    logo.addEventListener("click", () => {
      if (held) { held = false; return; }
      // in the hero there is no arrow (and you're already at the top), so no bubble
      if (arrow && arrow.classList.contains("is-visible")) showBubble();
    });
  }

  /* ------------------------------------------------------------------
     4. Nav: mobile menu, active section, hide on scroll down
     ------------------------------------------------------------------ */
  const nav = $(".nav");
  const toggle = $(".nav__toggle");
  function closeMenu() {
    nav.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open menu");
  }
  toggle.addEventListener("click", () => {
    const open = !nav.classList.contains("is-open");
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });
  document.addEventListener("click", (e) => { if (!nav.contains(e.target)) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  const navLinks = $$("[data-nav]");
  const sections = $$("[data-section]");
  let activeId = "";
  const setActive = (id) => {
    if (id === activeId) return;
    activeId = id;
    navLinks.forEach((a) => a.classList.toggle("is-active", a.dataset.nav === id));
  };

  /* ------------------------------------------------------------------
     5. Project tabs (switch)
     ------------------------------------------------------------------ */
  const sw = $(".switch");
  const tabs = $$(".switch__opt", sw);
  const selectTab = (btn, focus) => {
    tabs.forEach((t) => {
      const on = t === btn;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls"));
      panel.hidden = !on;
      if (on) $$(".reveal", panel).forEach((r) => r.classList.add("is-in"));
    });
    sw.dataset.active = btn.dataset.tab;
    if (focus) btn.focus();
    measureParallax();
    if (lenis) lenis.resize();
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        selectTab(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], true);
      }
    });
  });

  /* ------------------------------------------------------------------
     6. Copy email
     ------------------------------------------------------------------ */
  const toast = $(".toast");
  let toastTimer;
  const showToast = (msg) => {
    toast.innerHTML = `${icon("check")}<span>${esc(msg)}</span>`;
    toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-on"), 2200);
  };
  // Resume button before a resume is set: say so instead of jumping to the top
  $(".resume-btn").addEventListener("click", (e) => {
    if (!resumeHref(p.resume)) { e.preventDefault(); showToast("No resume to download yet"); }
  });
  const copyBtn = $(".copy-btn");
  copyBtn.addEventListener("click", async () => {
    const email = contactEmail();
    let ok = false;
    try {
      await navigator.clipboard.writeText(email);
      ok = true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = email;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
    }
    if (ok) {
      copyBtn.classList.add("is-copied");
      $(".copy-btn__label", copyBtn).textContent = "Copied!";
      showToast("Email copied to clipboard");
      setTimeout(() => {
        copyBtn.classList.remove("is-copied");
        $(".copy-btn__label", copyBtn).textContent = "Copy email";
      }, 2200);
    } else {
      showToast("Couldn't copy — please select the email manually");
    }
  });

  /* ------------------------------------------------------------------
     6b. Light / dark theme
     ------------------------------------------------------------------ */
  const themeBtn = $(".theme-toggle");
  const metaTheme = $('meta[name="theme-color"]');
  const applyTheme = (theme, animate) => {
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
    window.dispatchEvent(new CustomEvent("themechange", { detail: theme }));
  };
  applyTheme(document.documentElement.dataset.theme || "light", false);
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next, true);
    try { localStorage.setItem("theme", next); } catch {}
  });

  /* ------------------------------------------------------------------
     7. Back to top
     ------------------------------------------------------------------ */
  const toTop = $(".to-top");
  toTop.addEventListener("click", () => scrollToTarget("#about"));

  /* ------------------------------------------------------------------
     8. Reveal on scroll
     ------------------------------------------------------------------ */
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        }
      }),
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
  );
  $$(".reveal").forEach((el) => io.observe(el));

  /* ------------------------------------------------------------------
     9. Parallax + marquee + scroll-linked UI (single rAF loop)
     ------------------------------------------------------------------ */
  let parallaxEls = [];
  function measureParallax() {
    parallaxEls = $$("[data-speed]").map((el) => {
      const prev = el.style.transform;
      el.style.transform = "none";
      const r = el.getBoundingClientRect();
      el.style.transform = prev;
      return { el, speed: parseFloat(el.dataset.speed) || 0, top: r.top + window.scrollY, h: r.height };
    });
  }

  const marquees = $$("[data-marquee]").map((row) => ({
    row,
    dir: parseFloat(row.dataset.dir) || -1,
    x: 0,
    w: 0,
    speed: 0.7,
  }));
  function measureMarquees() {
    marquees.forEach((mq) => {
      const group = mq.row.querySelector(".marquee__group");
      if (!group) return;
      // keep only the original group, then clone enough copies to cover 2× the screen
      $$(".marquee__group", mq.row).slice(1).forEach((g) => g.remove());
      mq.w = group.offsetWidth || 1;
      const copies = Math.max(2, Math.ceil((window.innerWidth * 2) / mq.w) + 1);
      for (let i = 1; i < copies; i++) {
        const c = group.cloneNode(true);
        c.setAttribute("aria-hidden", "true");
        mq.row.appendChild(c);
      }
    });
  }

  const hero = $(".hero");
  const navWrap = $(".nav-wrap");

  // Layout numbers are measured once (and on resize) instead of every frame,
  // so scrolling never forces the browser to recalculate the page layout.
  const layout = { heroH: 0, docH: 0, tops: [] };
  function measureLayout() {
    layout.heroH = hero.offsetHeight || window.innerHeight;
    layout.docH = document.documentElement.scrollHeight;
    layout.tops = sections.map((s) => ({ id: s.dataset.section, top: s.offsetTop }));
  }
  let ringP = -1, topVisible = null;

  let lastY = window.scrollY;
  let velocity = 0;
  let navHidden = true;

  function onScrollFrame() {
    const y = lenis ? lenis.scroll : window.scrollY;
    const vh = window.innerHeight;
    const dy = y - lastY;
    lastY = y;
    velocity += (dy - velocity) * 0.12;

    const moved = Math.abs(dy) > 0.01;

    // parallax (only when the page actually moved)
    if (!reduceMotion && moved) {
      // starts at 0 at the top of the page, so the name sits exactly in place on load
      for (const pe of parallaxEls) {
        const off = Math.max(0, y) * pe.speed;
        pe.el.style.transform = `translate3d(0, ${(-off).toFixed(2)}px, 0)`;
      }
    }

    // marquee — drifts constantly, speeds up with scroll velocity
    if (!reduceMotion) {
      for (const mq of marquees) {
        mq.x += mq.dir * (mq.speed + Math.min(Math.abs(velocity) * 0.25, 8)) * (velocity < 0 ? -1 : 1);
        if (mq.w) {
          mq.x = ((mq.x % mq.w) + mq.w) % mq.w;
          mq.row.style.transform = `translate3d(${(-mq.x).toFixed(2)}px,0,0)`;
        }
      }
    }

    // back-to-top visibility + progress ring
    if (!moved && ringP >= 0) return;
    const max = layout.docH - vh;
    const showTop = y > vh * 0.6;
    if (showTop !== topVisible) { topVisible = showTop; toTop.classList.toggle("is-visible", showTop); }
    const pNow = max > 0 ? Math.round(Math.min(1, y / max) * 400) / 400 : 0;
    if (pNow !== ringP) { ringP = pNow; toTop.style.setProperty("--p", pNow); }

    // Nav: hidden while the hero fills most of the screen, always shown below it
    const inHero = y < layout.heroH * 0.5;
    if (inHero !== navHidden) {
      navHidden = inHero;
      navWrap.classList.toggle("is-hidden", inHero);
      navWrap.inert = inHero;
      if (inHero) closeMenu();
    }

    // active section
    const probe = y + vh * 0.35;
    let current = "about";
    for (const s of layout.tops) if (s.top <= probe) current = s.id;
    if (y + vh >= layout.docH - 4) current = "connect";
    setActive(current);

    // tell the sphere how far through the hero we are
    window.__heroProgress = Math.min(1, Math.max(0, y / layout.heroH));
  }

  function raf(t) {
    if (lenis) lenis.raf(t);
    onScrollFrame();
    requestAnimationFrame(raf);
  }

  function onResize() {
    measureParallax();
    measureMarquees();
    measureLayout();
  }
  // page height can change after fonts/images settle or when tabs switch
  if (window.ResizeObserver) new ResizeObserver(() => measureLayout()).observe(document.body);

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(onResize, 150);
  });

  /* ------------------------------------------------------------------
     Live updates: the site re-renders when the admin presses Save.
     In preview mode it follows every unsaved edit as you type.
     ------------------------------------------------------------------ */
  if (preview) {
    const badge = document.createElement("div");
    badge.className = "preview-badge";
    badge.setAttribute("role", "status");
    const drawBadge = () => {
      const unsaved = store && store.hasDraft();
      badge.innerHTML = `<span class="preview-badge__dot${unsaved ? " is-unsaved" : ""}"></span><span>Preview · ${
        unsaved ? "unsaved changes" : "same as live site"
      }</span>`;
    };
    drawBadge();
    document.body.appendChild(badge);
    if (store) store.subscribe(drawBadge, "draft");
    // shown again (Back/Forward, switching tabs): make sure the badge is current
    const recheckBadge = () => drawBadge();
    window.addEventListener("pageshow", recheckBadge);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) recheckBadge(); });
  }
  if (store) {
    const applyData = (d) => {
      data = d;
      renderContent();
      // new cards: show at once if already on screen, otherwise reveal on scroll
      $$(".reveal:not(.is-in)").forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add("is-in");
        else io.observe(el);
      });
      onResize();
      if (lenis) lenis.resize();
    };
    store.subscribe(applyData, preview ? "draft" : "published");
    // The browser may show this page again from its memory (Back/Forward) or
    // after it sat in a background tab: re-read the latest content then.
    const recheck = () => {
      const latest = preview ? store.getDraft() : store.get();
      if (JSON.stringify(latest) !== JSON.stringify(data)) applyData(latest);
    };
    window.addEventListener("pageshow", (e) => { if (e.persisted) recheck(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) recheck(); });
  }
  // theme switched in another tab (e.g. the admin panel)
  window.addEventListener("storage", (e) => {
    if (e.key === "theme" && e.newValue) applyTheme(e.newValue, true);
  });

  /* ------------------------------------------------------------------
     10. Start
     ------------------------------------------------------------------ */
  const start = () => {
    onResize();
    requestAnimationFrame(raf);
    requestAnimationFrame(() => document.body.classList.add("is-loaded"));
    const jumpTo = (y) => (lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : window.scrollTo(0, y));
    if (navType === "reload") {
      // Reload: always the hero
      jumpTo(0);
    } else if (navType === "back_forward") {
      // Back/Forward: put you back where you were (the hash may be from an earlier nav click)
      let y = 0;
      try { y = parseInt(sessionStorage.getItem(SCROLL_KEY), 10) || 0; } catch (_) {}
      if (y) setTimeout(() => jumpTo(y), 300);
    } else if (location.hash && $(location.hash)) {
      // Opened from a link with a #section: land on it
      setTimeout(() => scrollToTarget(location.hash), 300);
    }
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(start);
  } else start();
})();
