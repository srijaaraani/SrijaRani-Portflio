# Srija Rani — Portfolio

A minimal, single-page portfolio made with plain HTML, CSS and JavaScript. It needs no build step.

## Editing your content

### Admin panel (`/adm`)

Open the site's address with **`/adm`** on the end (for example `http://localhost:5173/adm`).

- **Passkey:** the password of your admin user in Supabase. It is asked on every visit and checked by Supabase, never stored in the site.
- **Tabs:** one per section: Hero, Marquee, Skills, Selected work (Projects / Creative Projects), Certifications, Education and Connect.
- **Connect:** your email address (shown in the Connect section, copied by "Copy email", opened in Gmail by the email buttons; leave it empty to hide them) and your link buttons such as GitHub or LinkedIn (button text, link and pixel icon). Links show as buttons in Connect and as icons under your name in the hero, in the order listed.
- **Draft, then Save (every section):** edits are kept as a draft; editing an item updates the draft as you type, and a half-filled "Add" form counts as unsaved too. The website changes only when you press **Save** (top right, or Ctrl/Cmd + S). The button is solid red while changes are waiting and solid teal once everything is live.
- **Lock:** asks first if there are unsaved changes (Save & lock, Discard & lock, or Cancel). You stay signed in for that browser tab (Preview, Back and reload included) until you press Lock or close the tab.
- **Preview:** the header button opens `/?preview`, which shows the draft live and has a small "Preview" badge. The normal site keeps showing the last saved version.
- **Reset to last saved:** throws the draft away (click twice to confirm).
- **Download resume:** in the admin panel, press **Update Resume** and paste the Google Drive link to your resume (sharing set to "Anyone with the link"), then Save. The site always shows a "Resume" button (same colours as the SR logo) next to the theme button, which opens the file in Google Drive; until a link is set, clicking it says "No resume to download yet".
- **Current status:** the tag at the top of the hero reads "Currently at:" with an optional date tag, then the **Title** (bold) and the Subtitle on their own lines. Edit it in the admin panel's **Current Status** tab; leave Title and Subtitle empty to show "Open to opportunities".
- **Order:** drag the grip on any card in the admin panel to reorder it; the site follows the same order. In Education, the top card is the latest and is marked "Latest"; it shows first on the site (left on desktop, top on phones). Projects, creative projects and certifications show 3 cards, then a "View all" button.

> **Database:** content lives in Supabase (connection in [`js/config.js`](js/config.js), tables and security rules in [`supabase/schema.sql`](supabase/schema.sql)). There is one table per section (`profile`, `marquee_items`, `skills`, `projects`, `certifications`, `education`, `connect_links`, `current_status`); each row is either `published` (live) or `draft` (unsaved). Visitors can only read the published content; only the admin user can change it. If the database can't be reached, the site falls back to `js/content.js`.
> Forgot the passkey? Change the admin user's password in Supabase (Authentication → Users).

### Starting / backup content

[`js/content.js`](js/content.js) holds one placeholder per section. It is the starting content and the backup the site shows if the database can't be reached; day-to-day editing happens in the admin panel.

- **Icons:** any pixel-icon name listed at the bottom of [`js/icons.js`](js/icons.js).
- **Certificates:** use a Google Drive link set to *Anyone with the link can view*.

## Previewing locally

```
node scripts/serve.js
```

Then open <http://localhost:5173/> for the site and <http://localhost:5173/adm> for the admin panel.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page structure |
| `adm/index.html` | Admin panel |
| `assets/favicon_light.ico`, `assets/favicon_dark.ico` | Browser tab icons (site and admin panel) for a light / dark browser. To change them, replace the files and keep the names |
| `css/style.css` | All styling: colours (light and dark) are at the top as variables |
| `css/admin.css` | Admin panel styling, built on the same variables |
| `js/content.js` | Starting / backup content (one placeholder per section) |
| `js/config.js` | Supabase connection (public URL + publishable key + admin email) |
| `js/store.js` | Content store: Supabase + local copy, published content and unsaved draft |
| `supabase/schema.sql` | Database: one table per section, security rules and the save/publish functions (matches the live project; safe to re-run) |
| `js/admin.js` | Admin panel: passkey, tabs, forms |
| `js/icons.js` | Pixel icon set (drawn from tiny `#` grids) |
| `js/sphere.js` | Animated teal particle sphere in the background |
| `js/main.js` | Rendering, smooth scroll, nav, tabs, marquee, copy-email, theme |
| `scripts/serve.js` | Tiny local dev server |
| `middleware.js` | Link previews: for sharing bots (WhatsApp, LinkedIn, …) fills the description with the live hero subtitle (runs on Vercel) |
| `assets/sharetb.png` | Link-preview thumbnail shown when the site is shared. To change it, replace the file and keep the name (square PNG, e.g. 1080 × 1080, under 500 KB) |

## Publishing (Vercel)

1. On [vercel.com](https://vercel.com) choose **Add New → Project** and import this GitHub repository.
2. Framework preset: **Other**. Leave the build command and output directory empty (it's a static site).
3. Deploy. The site is at `https://<project>.vercel.app/` and the admin panel at `…/adm`.

Every push to `main` redeploys automatically. No environment variables are needed: the public Supabase settings are in `js/config.js`.
