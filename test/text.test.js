const test = require("node:test");
const assert = require("node:assert/strict");

const { htmlToText, extractTitle } = require("../lib/text");

test("htmlToText strips tags and collapses whitespace", () => {
  const html = "<html><body><h1>Hi</h1>\n<p>Hello   <b>world</b>.</p></body></html>";
  assert.equal(htmlToText(html), "Hi Hello world .");
});

test("htmlToText drops script, style, nav, header and footer content", () => {
  const html = `
    <header>Site nav</header>
    <nav>Home | About</nav>
    <main><p>Main content</p></main>
    <script>console.log("x")</script>
    <style>body { color: red; }</style>
    <footer>Copyright</footer>
  `;
  assert.equal(htmlToText(html), "Main content");
});

test("htmlToText respects a custom skipTags list, e.g. to keep an article's own <header>", () => {
  const html = `
    <header><h1>Article Title</h1><p>Subtitle text</p></header>
    <nav>Home | About</nav>
    <main><p>Main content</p></main>
    <footer>Copyright</footer>
  `;
  assert.equal(
    htmlToText(html, { skipTags: ["nav", "footer"] }),
    "Article Title Subtitle text Main content"
  );
});

test("htmlToText decodes common HTML entities", () => {
  assert.equal(htmlToText("<p>Tom &amp; Jerry &mdash;&nbsp;&quot;fun&quot;</p>").includes("Tom & Jerry"), true);
});

test("extractTitle prefers <title>, falls back to <h1>, else undefined", () => {
  assert.equal(extractTitle("<title>Page Title</title><h1>Heading</h1>"), "Page Title");
  assert.equal(extractTitle("<h1>Only Heading</h1>"), "Only Heading");
  assert.equal(extractTitle("<p>No title here</p>"), undefined);
});
