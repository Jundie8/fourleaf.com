# tryfourleaf.com

The Four Leaf Labs site: a home page, the YourMenu app pages (about, support, privacy, terms). Plain HTML, one stylesheet and two optional scripts. No framework, no build step, no
third-party requests. Merging to `main` deploys it (GitHub Pages, `CNAME` = tryfourleaf.com).

## Look at it

    python3 -m http.server 8000

then open <http://localhost:8000>. Pages use root-relative URLs, so serve the repo root.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Home, a single screen: the clover field and the YourMenu card. Contact and legal links live under the two tabs |
| `yourmenu/` | YourMenu's pages: `index.html`, `support/`, `privacy/`, `terms/` |
| `greenlit/` | Redirects from the app's old name to `yourmenu/`; builds already installed link here |
| `404.html` | Not-found page |
| `googleeb4c2e65560313a2.html` | Proves ownership to Google Search Console. Keep it: deleting it ends the verification |
| `style.css` | Every style, tokens at the top. The site is dark only |
| `site.js` | Optional behaviour: clover, ladybug, demo, legal-page index, small touches |
| `field.js` | The clover field behind every page (hand-written WebGL2). `<body data-field>` places the big clover: `home`, `left`, `right` or `away` |
| `scripts/` | `stamp.sh` and `check.py` (below) |

## Ground rules

- **Nothing from elsewhere.** System fonts, no analytics, no CDN. Each page carries a
  Content-Security-Policy that makes the browser enforce this.
- **Works without JavaScript.** `site.js` only adds the playful layer. The clover's leaf picker and
  the YourMenu demo's default state are plain HTML and CSS.
- **Anything that moves can be stopped.** The pause button in the header (`.motion`, added by `site.js`) freezes the
  field, the ladybug and every animation: it puts `still` on `<html>`. New motion must check `calm()` or `.still`.
- **Motion respects `prefers-reduced-motion`.** Animations, confetti and haptics all switch off, and the
  clover field becomes one still picture.
- **The privacy and terms text is legal copy.** Change layout freely; change wording on purpose.

## Before you commit

    sh scripts/stamp.sh     # after editing style.css, site.js or field.js
    python3 scripts/check.py

`stamp.sh` puts a content hash on the CSS and JS links (`/style.css?v=…`). GitHub Pages caches each
file for up to ten minutes, so without a fresh URL a visitor could get new HTML with old CSS.
`check.py` finds broken markup, dead links and anchors, stale hashes, and a Content-Security-Policy
whose inline-script hash no longer matches. CI runs it on every push and pull request.

If you edit the small inline script in each page's `<head>`, update its `sha256-…` in that page's
Content-Security-Policy (the check prints the new value).

## What the site keeps in your browser

Two things in `sessionStorage`, only for the length of a visit and never sent anywhere: `fl-field` says where
the wind and camera were, so the next page carries on from there, and `fl-still` is set if you paused motion.

## Small secrets

Type `luck` on any page.
