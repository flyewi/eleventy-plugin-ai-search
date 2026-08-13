// Minimal, dependency-free HTML -> plain text conversion. Good enough to
// turn rendered Eleventy output into embeddable prose without pulling in a
// full DOM parser. Callers that need higher fidelity (e.g. respecting a
// custom "skip navigation" region) can supply their own `extractText`.

// <header>/<footer> are ambiguous in practice: on many sites they're pure
// site chrome (masthead, site footer) and should be dropped, but plenty of
// templates also use a semantic <header> for a single article's own title
// block (heading, byline, breadcrumbs) — stripping that silently deletes
// the most important text on the page. Callers whose template does the
// latter should pass a narrower `skipTags` (e.g. without "header").
const DEFAULT_SKIP_TAGS = ["script", "style", "noscript", "svg", "nav", "header", "footer"];

function stripSkippedTags(html, skipTags) {
  let out = html;
  for (const tag of skipTags) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, "gi"), " ");
  }
  return out;
}

const ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

function decodeEntities(text) {
  return text
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m])
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function htmlToText(html, { skipTags = DEFAULT_SKIP_TAGS } = {}) {
  if (!html) return "";
  const withoutTags = stripSkippedTags(html, skipTags).replace(/<[^>]+>/g, " ");
  return decodeEntities(withoutTags).replace(/\s+/g, " ").trim();
}

function extractTitle(html) {
  if (!html) return undefined;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) return decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim();

  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) return decodeEntities(h1Match[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

  return undefined;
}

module.exports = { htmlToText, extractTitle, DEFAULT_SKIP_TAGS };
