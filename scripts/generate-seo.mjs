// Runs after `vite build` (npm "postbuild"). Writes real, crawlable files into dist/:
//
//   /archive/             what the Archive is and how to play it (NO answers)
//   /guides/...           starting-word guides (5-8 letters) and how to play
//   /about/               what ClueLux is and how it works
//   /sitemap.xml, /llms.txt
//   /puzzle/<date>/       small redirect pages back to /archive/ (old answer pages are gone)
//
// Answers are deliberately never published: the archive is something you play.
// A network failure never fails the build.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const SITE = process.env.SITE_URL || 'https://cluelux.com';
// The direct API, not the CDN: the CDN's word file ignores ?date= and always
// returns today's word.
const API = process.env.WORD_API_URL || 'https://qp5p347l9l.execute-api.us-east-1.amazonaws.com/prod';
const LAUNCH = '2026-11-01'; // puzzle #1
const DIST = process.env.DIST_DIR || 'dist';
// IndexNow (Bing, Yandex, Naver, Seznam, Yep). The key is public by design: the same
// text is served at /<key>.txt to prove we own the site. Google ignores IndexNow.
const INDEXNOW_KEY = 'c5b7629fa3d3ce10849937aa6105b657';

// ---------- dates (ET calendar, via UTC arithmetic so the machine's zone never matters) ----------

function todayET() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts; // en-CA gives YYYY-MM-DD
}
const toUTC = (d) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day); };
const shift = (d, n) => new Date(toUTC(d) + n * 86400000).toISOString().slice(0, 10);
const gameNumber = (d) => Math.round((toUTC(d) - toUTC(LAUNCH)) / 86400000) + 1;
const pretty = (d) => new Date(toUTC(d)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const prettyShort = (d) => new Date(toUTC(d)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
const monthLabel = (d) => new Date(toUTC(d)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long' });

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const titleCase = (w) => w.charAt(0) + w.slice(1).toLowerCase();

// ---------- fetching ----------

async function fetchDay(date) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${API}/daily-word?date=${date}`, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 400 * attempt));
  }
  return null;
}

/** The API answers a missing day with a built-in fallback word; never publish that. */
function isRealWord(d) {
  if (!d || typeof d.word !== 'string' || !d.word || !Array.isArray(d.hints) || d.hints.length === 0) return false;
  const isFallback = d.word === 'LIGHT' && d.hints.length === 3;
  return !isFallback;
}

// ---------- page chrome ----------

const CSS = `
:root{--paper:#f7f5f0;--surface:#fdfcf9;--ink:#2a2723;--soft:#5f5b53;--butter:#ffe58a;--mint:#a8f0d0;--line:#2a2723}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.6 "Instrument Sans",system-ui,sans-serif;
background-image:linear-gradient(rgba(42,39,35,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(42,39,35,.06) 1px,transparent 1px);background-size:32px 32px}
a{color:var(--ink)}
.wrap{max-width:720px;margin:0 auto;padding:0 20px}
header.site{border-bottom:2px solid var(--line);background:var(--paper)}
header.site .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 20px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;font:700 24px "Bricolage Grotesque","Instrument Sans",sans-serif;text-decoration:none;letter-spacing:-.02em}
.brand svg{width:36px;height:36px}
nav a{margin-left:16px;font-weight:600;text-decoration:none;border-bottom:2px solid transparent}
nav a:hover,nav a:focus-visible{border-bottom-color:var(--ink)}
main{padding:28px 0 48px}
h1{font:700 clamp(28px,6vw,40px)/1.1 "Bricolage Grotesque","Instrument Sans",sans-serif;letter-spacing:-.02em;margin:.2em 0 .4em}
h3{font:700 18px/1.3 "Bricolage Grotesque","Instrument Sans",sans-serif;margin:1.2em 0 .2em}
h2{font:700 22px/1.2 "Bricolage Grotesque","Instrument Sans",sans-serif;margin:1.6em 0 .4em}
.crumbs{font-size:14px;color:var(--soft)}
.card{background:var(--surface);border:2px solid var(--line);border-radius:18px;box-shadow:4px 4px 0 var(--line);padding:18px 20px;margin:18px 0}
.answer{display:inline-block;background:var(--mint);border:2px solid var(--line);border-radius:14px;box-shadow:3px 3px 0 var(--line);padding:4px 16px;font:700 clamp(26px,6vw,36px) "Bricolage Grotesque",sans-serif;letter-spacing:.04em}
ol.clues{padding-left:1.3em;margin:.4em 0}
ol.clues li{margin:.5em 0}
.btn{display:inline-block;background:var(--butter);border:2px solid var(--line);border-radius:14px;box-shadow:3px 3px 0 var(--line);padding:10px 20px;font-weight:700;text-decoration:none}
.btn:hover,.btn:focus-visible{transform:translate(1px,1px);box-shadow:2px 2px 0 var(--line)}
.pn{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:28px;font-weight:600}
ul.days{list-style:none;padding:0;columns:2 280px;column-gap:24px}
ul.days li{margin:.35em 0;break-inside:avoid}
footer.site{border-top:2px solid var(--line);padding:18px 0;font-size:14px;color:var(--soft)}
:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const BOLT = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g transform="translate(32 32) scale(1.08) translate(-31 -32)" stroke-linejoin="round"><path fill="#2a2723" stroke="#2a2723" stroke-width="2.6" transform="translate(-1 2)" d="M37 8 L20 36 h11 L26 56 l20-28 h-12 z"/><path fill="#ffe58a" stroke="#2a2723" stroke-width="2.6" transform="translate(-3 0)" d="M37 8 L20 36 h11 L26 56 l20-28 h-12 z"/></g></svg>`;

function layout({ title, description, path: urlPath, body, jsonLd, robots = 'index,follow,max-image-preview:large', canonical, refresh }) {
  const url = `${SITE}${urlPath}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical || url)}">
<meta name="robots" content="${robots}">${refresh ? `\n<meta http-equiv="refresh" content="0; url=${esc(refresh)}">` : ''}
<meta name="theme-color" content="#f7f5f0">
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=2">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="ClueLux">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}/og-image.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&family=Instrument+Sans:wght@400;600&display=swap" rel="stylesheet">
<style>${CSS}</style>
<link rel="sitemap" type="application/xml" href="/sitemap.xml">
${[].concat(jsonLd || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="/">${BOLT}<span>ClueLux</span></a>
<nav aria-label="Main"><a href="/">Play</a><a href="/archive/">Archive</a><a href="/guides/">Guides</a><a href="/about/">About</a></nav>
</div></header>
<main><div class="wrap">
${body}
</div></main>
<footer class="site"><div class="wrap">ClueLux is a daily word puzzle with clues. A new word arrives every day at midnight Eastern Time. <a href="mailto:hello@cluelux.com">hello@cluelux.com</a></div></footer>
</body>
</html>
`;
}

// ---------- pages ----------

function redirectPage(date) {
  return layout({
    title: 'ClueLux Archive',
    description: 'Play every past ClueLux puzzle in the Archive.',
    path: `/puzzle/${date}/`,
    canonical: `${SITE}/archive/`,
    robots: 'noindex,follow',
    refresh: '/archive/',
    body: `<h1>ClueLux Archive</h1><p>Past puzzles are played, not listed. <a href="/archive/">Go to the Archive</a>.</p>`,
  });
}

function archivePage(count) {
  const body = `<p class="crumbs"><a href="/">ClueLux</a> › Archive</p>
<h1>ClueLux Archive</h1>
<p>Missed a day? Play it now. The Archive holds every past ClueLux puzzle${count ? ` (${count} so far)` : ''}, each with its six guesses and its clues.</p>
<p><a class="btn" href="/?play=archive">Play the Archive</a></p>
<h2>Who can play</h2>
<ul>
<li>Yesterday's puzzle is open to everyone.</li>
<li>Sign in with Google to play every earlier day and keep your progress on all your devices.</li>
</ul>
<h2>How it works</h2>
<p>Pick a day, guess the word, and open clues when you need them. Answers are not posted anywhere, so no puzzle is spoiled. After you finish, you see what the word means, an example sentence and where it comes from.</p>
<h2>Warm up first</h2>
<p>New here? Read <a href="/guides/how-to-play/">how to play</a> or browse the <a href="/guides/">starting word guides</a>.</p>`;
  return layout({
    title: 'ClueLux Archive – Play Past Puzzles',
    description: 'Play every past ClueLux daily word puzzle. Yesterday is free for everyone; sign in with Google to unlock the rest.',
    path: '/archive/',
    body,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'ClueLux', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Archive', item: `${SITE}/archive/` },
      ],
    }],
  });
}

// ---------- guides ----------

// Starting-word guides. Words are common English words (checked against a word-frequency list).
// "coverage" sets use every letter of the alphabet at least once.
const GUIDES = [
  { n: 5, openers: ['about', 'their', 'would', 'other', 'after', 'first'], coverage: ['fight', 'quack', 'jumpy', 'vixen', 'blows', 'crazy', 'would'] },
  { n: 6, openers: ['should', 'around', 'during', 'family', 'second', 'number'], coverage: ['should', 'making', 'object', 'verify', 'expand', 'wizard', 'liquid'] },
  { n: 7, openers: ['another', 'company', 'country', 'working', 'problem', 'history'], coverage: ['working', 'subject', 'example', 'holiday', 'forever', 'squeeze'] },
  { n: 8, openers: ['children', 'question', 'yourself', 'personal', 'security', 'industry'], coverage: ['favorite', 'physical', 'question', 'textbook', 'judgment', 'wizardry'] },
];
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';
for (const g of GUIDES) {
  const missing = [...ALPHABET].filter((c) => !g.coverage.join('').includes(c));
  if (missing.length) console.warn(`[seo] ${g.n}-letter coverage set misses: ${missing.join(' ')}`);
  for (const w of [...g.openers, ...g.coverage]) if (w.length !== g.n || (g.openers.includes(w) && new Set(w).size !== w.length)) console.warn(`[seo] check word "${w}" for ${g.n}-letter guide`);
}
const NUM = { 5: 'five', 6: 'six', 7: 'seven', 8: 'eight' };
const chips = (words) => `<p>${words.map((w) => `<span class="answer" style="font-size:20px;margin:0 6px 8px 0">${esc(w.toUpperCase())}</span>`).join(' ')}</p>`;

function startingWordsPage(g) {
  const { n } = g;
  const others = GUIDES.filter((x) => x.n !== n);
  const used = new Set(g.coverage.join(''));
  const body = `<p class="crumbs"><a href="/">ClueLux</a> › <a href="/guides/">Guides</a> › ${n}-letter words</p>
<h1>Best ${n}-Letter Starting Words</h1>
<p>A good first guess tests many different letters at once. Here are common ${NUM[n]}-letter words that do that well, plus a short list that touches every key on the keyboard.</p>
<h2>Strong openers</h2>
<p>Each word below uses ${n} different letters and is a word most people know, so it is easy to remember and type.</p>
${chips(g.openers)}
<h2>Cover the whole keyboard</h2>
<p>Play these ${g.coverage.length} words as practice guesses and you will have tried all 26 letters (${used.size} different letters used, nothing missing).</p>
${chips(g.coverage)}
<p>You will not use them all in a real game, because you only get six guesses. Use the list to learn which letters are common and which are rare.</p>
<h2>How to use a starting word</h2>
<ol class="clues">
<li>Open with a word of different letters, so every guess tests ${n} new letters.</li>
<li>Read the colours. Green is the right spot, yellow is the right letter in the wrong spot, grey is not in the word.</li>
<li>Make your second guess from new letters, not the same ones again.</li>
<li>When you are stuck, open the next clue. In ClueLux every wrong guess unlocks a clue.</li>
</ol>
<h2>Rare letters</h2>
<p>J, Q, X and Z show up in very few words, so do not spend early guesses on them. Save them for when the clues point there.</p>
<p>Other lengths: ${others.map((x) => `<a href="/guides/best-${x.n}-letter-starting-words/">${x.n} letters</a>`).join(' · ')}</p>
<p><a class="btn" href="/">Play today's puzzle</a></p>`;
  return layout({
    title: `Best ${n}-Letter Starting Words`,
    description: `Strong first guesses for ${n}-letter word puzzles, plus a short list of ${NUM[n]}-letter words that covers every letter of the keyboard.`,
    path: `/guides/best-${n}-letter-starting-words/`,
    body,
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'Article',
      headline: `Best ${n}-Letter Starting Words`, image: `${SITE}/og-image.png`,
      mainEntityOfPage: `${SITE}/guides/best-${n}-letter-starting-words/`,
      author: { '@type': 'Organization', name: 'ClueLux' },
      publisher: { '@type': 'Organization', name: 'ClueLux', logo: { '@type': 'ImageObject', url: `${SITE}/icons/icon-512.png` } },
    }],
  });
}

const PLAY_FAQ = [
  ['How many guesses do I get?', 'Six.'],
  ['What do the colours mean?', 'Green is the right letter in the right spot. Yellow is a letter that is in the word but in another spot. Grey is a letter that is not in the word.'],
  ['What are clues?', 'Each wrong guess unlocks a clue about the word. You choose whether to open it. Using fewer clues is a better result.'],
  ['When does the next word arrive?', 'Every day at midnight Eastern Time.'],
  ['What is the streak?', 'The number of days in a row you solve the puzzle. You get one grace day each week, so a single missed day will not end it.'],
  ['Can I play old puzzles?', 'Yes, in the Archive. Yesterday is open to everyone, and signing in with Google unlocks the rest.'],
];

function howToPlayPage() {
  const body = `<p class="crumbs"><a href="/">ClueLux</a> › <a href="/guides/">Guides</a> › How to play</p>
<h1>How to Play ClueLux</h1>
<p>ClueLux is a daily word puzzle. Find the word in six guesses. Every wrong guess unlocks a clue.</p>
<h2>The rules</h2>
<ol class="clues">
<li>Type a word of the right length and submit it.</li>
<li>Tiles turn green, yellow or grey to show how close you are.</li>
<li>After a wrong guess, a clue unlocks. Open it only if you want it.</li>
<li>Solve the word in six guesses or fewer.</li>
</ol>
<h2>Questions</h2>
${PLAY_FAQ.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n')}
<h2>Tips</h2>
<p>Start with a word that uses many different letters. See the <a href="/guides/">starting word guides</a> for ${GUIDES.map((g) => g.n).join(', ')}-letter words.</p>
<p><a class="btn" href="/">Play today's puzzle</a></p>`;
  return layout({
    title: 'How to Play ClueLux',
    description: 'The rules of ClueLux: six guesses, colour feedback, clues that unlock after each miss, daily streaks and the Archive.',
    path: '/guides/how-to-play/',
    body,
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: PLAY_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }],
  });
}

function guidesIndexPage() {
  const body = `<p class="crumbs"><a href="/">ClueLux</a> › Guides</p>
<h1>ClueLux Guides</h1>
<p>Short guides to help you solve more puzzles.</p>
<ul class="days" style="columns:1">
<li><a href="/guides/how-to-play/">How to play ClueLux</a></li>
${GUIDES.map((g) => `<li><a href="/guides/best-${g.n}-letter-starting-words/">Best ${g.n}-letter starting words</a></li>`).join('\n')}
</ul>
<p><a class="btn" href="/">Play today's puzzle</a></p>`;
  return layout({
    title: 'ClueLux Guides',
    description: 'How to play ClueLux and the best starting words for 5, 6, 7 and 8 letter word puzzles.',
    path: '/guides/',
    body,
  });
}

const FAQ = [
  ['What is ClueLux?', 'ClueLux is a daily word puzzle. Each day there is one new word to find in six guesses, and each wrong guess unlocks a new clue.'],
  ['How many guesses do I get?', 'You get six guesses. After each guess the letters turn green, yellow or grey to show how close you are.'],
  ['How do the clues work?', 'Every wrong guess unlocks the next clue. You choose whether to open it, and using fewer clues gives you a better result.'],
  ['When does the new word arrive?', 'A new word arrives every day at midnight Eastern Time.'],
  ['Do I need an account?', 'No. You can play without making an account. Signing in with Google is optional and saves your progress across devices.'],
  ['Where is the ClueLux Archive?', 'Every past puzzle can be played in the ClueLux Archive. Yesterday is open to everyone, and signing in with Google unlocks the rest.'],
];

function aboutPage() {
  const body = `<p class="crumbs"><a href="/">ClueLux</a> › About</p>
<h1>About ClueLux</h1>
<p>ClueLux is a daily word puzzle where the clues light the way. Every day there is one new word. You guess it in six tries, and each time you miss, a new clue unlocks to help you.</p>
<h2>How to play</h2>
<ol class="clues">
<li>Type a word of the right length and submit it.</li>
<li>Green means the right letter in the right spot. Yellow means the letter is in the word but in a different spot. Grey means it is not in the word.</li>
<li>After a wrong guess, a new clue unlocks. Open it only if you want it. The fewer clues you use, the better your result.</li>
<li>Solve the word in six guesses or fewer.</li>
</ol>
<h2>Why clues?</h2>
<p>Most word games reward luck with letters. ClueLux is built around learning: each clue points toward the meaning of the word, so you finish knowing something new. After every game you see the meaning, an example sentence and where the word comes from. See <a href="/guides/">our guides</a> for tips.</p>
<h2>A new word every day</h2>
<p>A new puzzle arrives every day at midnight Eastern Time. Keep your streak going by playing on consecutive days, and share your result with friends. You can play without making an account. Play earlier puzzles in the <a href="/archive/">ClueLux Archive</a>.</p>
<h2>Your privacy</h2>
<p>You do not need an account to play. To count roughly how many people play each day, your device creates a random ID that is not linked to your name or email, and it is deleted after a few days.</p>
<h2>Frequently asked questions</h2>
${FAQ.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n')}
<h2>Get in touch</h2>
<p>Questions, ideas or a word you would love to see? Email <a href="mailto:hello@cluelux.com">hello@cluelux.com</a> or find us on Instagram at <a href="https://instagram.com/playcluelux" rel="noopener">@playcluelux</a>.</p>
<p><a class="btn" href="/">Play today's puzzle</a></p>`;
  return layout({
    title: 'About ClueLux – A Daily Word Puzzle Where the Clues Light the Way',
    description: 'ClueLux is a daily word puzzle. Guess one word in six tries, unlock clues as you go, and learn what the word means and where it comes from.',
    path: '/about/',
    body,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }, {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'ClueLux', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'About', item: `${SITE}/about/` },
      ],
    }],
  });
}

function sitemap() {
  const urls = [
    { loc: `${SITE}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${SITE}/archive/`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${SITE}/guides/`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${SITE}/guides/how-to-play/`, changefreq: 'monthly', priority: '0.7' },
    ...GUIDES.map((g) => ({ loc: `${SITE}/guides/best-${g.n}-letter-starting-words/`, changefreq: 'monthly', priority: '0.7' })),
    { loc: `${SITE}/about/`, changefreq: 'monthly', priority: '0.5' },
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`;
}

function llmsTxt() {
  return `# ClueLux

> ClueLux is a daily word puzzle. A new word arrives every day at midnight US Eastern Time. Players have six guesses, and each wrong guess unlocks a new clue. After a game, ClueLux shows what the word means, an example sentence and where the word comes from. No account is needed to play.

## Key pages
- [Play today's puzzle](${SITE}/): the game itself.
- [ClueLux Archive](${SITE}/archive/): play past puzzles. Yesterday is open to everyone; sign in with Google for the rest. Answers are not published.
- [How to play](${SITE}/guides/how-to-play/)
- [Best 5-letter starting words](${SITE}/guides/best-5-letter-starting-words/)
- [Best 6-letter starting words](${SITE}/guides/best-6-letter-starting-words/)
- [Best 7-letter starting words](${SITE}/guides/best-7-letter-starting-words/)
- [Best 8-letter starting words](${SITE}/guides/best-8-letter-starting-words/)
- [About ClueLux](${SITE}/about/)
- [Sitemap](${SITE}/sitemap.xml)

## Notes
- ClueLux does not publish puzzle answers.
- Contact: hello@cluelux.com
`;
}

/**
 * Tells IndexNow search engines (Bing, Yandex, Naver, Seznam, Yep) that these URLs are
 * new. Only from the real Amplify build of master (or when INDEXNOW=1), never from a
 * laptop. Best-effort: a failure is logged and ignored.
 */
async function pingIndexNow(urls) {
  if (process.env.AWS_BRANCH !== 'master' && process.env.INDEXNOW !== '1') return;
  try {
    const res = await fetch('https://api.indexnow.org/IndexNow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: urls }),
      signal: AbortSignal.timeout(20000),
    });
    console.log(`[seo] IndexNow: submitted ${urls.length} URLs, response ${res.status}`);
  } catch (err) {
    console.warn('[seo] IndexNow ping failed (ignored):', err.message);
  }
}

async function write(file, contents) {
  const full = path.join(DIST, file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, contents);
}

// ---------- main ----------

async function main() {
  if (!existsSync(DIST)) {
    console.warn(`[seo] ${DIST}/ not found - run the build first. Nothing written.`);
    return;
  }
  // Old per-day answer pages: replaced by small redirects to the Archive.
  const last = shift(todayET(), -1);
  let count = 0;
  for (let d = LAUNCH; d <= last; d = shift(d, 1)) {
    await write(`puzzle/${d}/index.html`, redirectPage(d));
    count++;
  }
  await write('puzzle/index.html', redirectPage('').replace('/puzzle//', '/puzzle/'));
  await write('archive/index.html', archivePage(count));
  await write('guides/index.html', guidesIndexPage());
  await write('guides/how-to-play/index.html', howToPlayPage());
  for (const g of GUIDES) await write(`guides/best-${g.n}-letter-starting-words/index.html`, startingWordsPage(g));
  await write('about/index.html', aboutPage());
  await write('sitemap.xml', sitemap());
  await write('llms.txt', llmsTxt());

  // Homepage: fill the plain-HTML fallback (what a crawler sees before JavaScript runs)
  const indexFile = path.join(DIST, 'index.html');
  if (existsSync(indexFile)) {
    const links = [['/guides/how-to-play/', 'How to play'], ...GUIDES.map((g) => [`/guides/best-${g.n}-letter-starting-words/`, `Best ${g.n}-letter starting words`])]
      .map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join('');
    const html = await readFile(indexFile, 'utf8');
    await writeFile(indexFile, html.replace('<!--RECENT_PUZZLES-->', links));
  }

  await pingIndexNow([`${SITE}/`, `${SITE}/archive/`, `${SITE}/guides/`, `${SITE}/guides/how-to-play/`, ...GUIDES.map((g) => `${SITE}/guides/best-${g.n}-letter-starting-words/`)]);
  console.log(`[seo] wrote archive, guides (${GUIDES.length + 2}), about, sitemap, ${count} redirect pages.`);
}

main().catch((err) => {
  // Never fail the site build because of SEO pages.
  console.warn('[seo] failed, site build continues:', err);
});
