/* =========================================================================
   LINK PREVIEWS (Vercel Routing Middleware)
   When the site's link is shared, apps like WhatsApp and LinkedIn send a bot
   that reads the page's tags (it doesn't run JavaScript). For those bots only,
   this fills the description tags with the live hero subtitle from the
   database, so the preview always matches the site.

   • Normal visitors never go through this: the page is served as usual.
   • If anything fails, the bot simply gets the normal page (with the
     fallback text written in index.html).
   ========================================================================= */
export const config = { matcher: "/" };

// Public values (same as js/config.js): readable by anyone, write-protected by the database rules
const DB_URL = "https://jfmscqishhrnulviffyg.supabase.co";
const DB_KEY = "sb_publishable_NxJsC4Nuej3shqi6ysceZg_Z63R9heA";

const PREVIEW_BOTS = /facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegrambot|twitterbot|linkedinbot|slackbot|discordbot|skypeuripreview|pinterest|redditbot|embedly|iframely|vkshare|applebot|googlebot|bingbot|bot\b|crawler|spider/i;

const escapeAttr = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function middleware(request) {
  if (!PREVIEW_BOTS.test(request.headers.get("user-agent") || "")) return; // a person: serve the page as usual
  try {
    const [page, res] = await Promise.all([
      fetch(new URL("/index.html", request.url)),
      fetch(`${DB_URL}/rest/v1/rpc/get_content`, {
        method: "POST",
        headers: { apikey: DB_KEY, Authorization: `Bearer ${DB_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_stage: "published" }),
        signal: AbortSignal.timeout(2500),
      }),
    ]);
    if (!page.ok || !res.ok) return;
    const doc = await res.json();
    const tagline = doc && doc.profile && String(doc.profile.tagline || "").trim();
    if (!tagline) return;
    const html = (await page.text()).replace(
      /(<meta\b[^>]*\bdata-sync="tagline"[^>]*\bcontent=")[^"]*(")/g,
      (_, start, end) => start + escapeAttr(tagline) + end
    );
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=60" },
    });
  } catch (e) {
    return; // database slow or unreachable: the normal page is fine
  }
}
