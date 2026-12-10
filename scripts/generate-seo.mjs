// Runs after `vite build` (npm "postbuild"). Writes real, crawlable files into dist/:
//
//   /puzzle/YYYY-MM-DD/   one page per FINISHED day: the answer, the clues, the meaning
//   /puzzle/              an index of every finished day
//   /about/               what ClueLux is and how it works
//   /sitemap.xml          the homepage + the pages above
//   and a "recent answers" list injected into the homepage's plain-HTML fallback
//
// Only days that are over are ever published. The word API refuses to return
// today's or a future word for a dated request, and this script also stops at
// yesterday (ET), so a page can never give away an answer early.
//
// The pages are built when the site is built, so a new day's page appears on
// the next build. A scheduled rebuild shortly after midnight ET keeps it daily.
// A network failure never fails the build: affected days are skipped and the
// next build fills them in.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const SITE = process.env.SITE_URL || 'https://cluelux.com';
// The direct API, not the CDN: the CDN's word file ignores ?date= and always
// returns today's word.
const API = process.env.WORD_API_URL || 'https://qp5p347l9l.execute-api.us-east-1.amazonaws.com/prod';
const LAUNCH = '2026-11-01'; // puzzle #1
const DIST = process.env.DIST_DIR || 'dist';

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

function layout({ title, description, path: urlPath, body, jsonLd }) {
  const url = `${SITE}${urlPath}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="index,follow,max-image-preview:large">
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
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="/">${BOLT}<span>ClueLux</span></a>
<nav aria-label="Main"><a href="/">Play</a><a href="/puzzle/">Past answers</a><a href="/about/">About</a></nav>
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

function puzzlePage(day, prev, next) {
  const n = gameNumber(day.date);
  const word = day.word.toUpperCase();
  const when = pretty(day.date);
  const meaning = day.definition ? ` ${day.definition.replace(/\.$/, '')}.` : '';
  const description = `ClueLux #${n} answer for ${when}: ${word}.${meaning} See all ${day.hints.length} clues${day.example ? ', an example sentence' : ''} and how to play.`.slice(0, 300);
  const clues = day.hints.map((h) => `<li>${esc(h)}</li>`).join('\n');
  const parts = [];
  parts.push(`<p class="crumbs"><a href="/">ClueLux</a> › <a href="/puzzle/">Past answers</a> › #${n}</p>`);
  parts.push(`<h1>ClueLux #${n} answer: ${esc(word)}</h1>`);
  parts.push(`<p>This is the answer to ClueLux puzzle #${n}, published on ${esc(when)}. The word was <strong>${esc(titleCase(word))}</strong>, a ${word.length}-letter word.</p>`);
  parts.push(`<p><span class="answer" aria-label="Answer">${esc(word)}</span></p>`);
  if (day.definition) parts.push(`<h2>What it means</h2><p>${esc(day.definition)}</p>`);
  if (day.example) parts.push(`<h2>In a sentence</h2><p><em>“${esc(day.example)}”</em></p>`);
  if (day.origin) parts.push(`<h2>Where the word comes from</h2><p>${esc(day.origin)}</p>`);
  parts.push(`<h2>The ${day.hints.length} clues</h2><div class="card"><ol class="clues">\n${clues}\n</ol></div>`);
  parts.push(`<p>In ClueLux, each wrong guess unlocks the next clue, so you can solve the word with as few clues as you can.</p>`);
  parts.push(`<p><a class="btn" href="/">Play today's puzzle</a></p>`);
  parts.push(`<nav class="pn" aria-label="Other answers"><span>${prev ? `<a href="/puzzle/${prev}/">← #${gameNumber(prev)} · ${esc(prettyShort(prev))}</a>` : ''}</span><span>${next ? `<a href="/puzzle/${next}/">#${gameNumber(next)} · ${esc(prettyShort(next))} →</a>` : ''}</span></nav>`);
  return layout({
    title: `ClueLux #${n} Answer (${prettyShort(day.date)}): ${word} – Clues & Meaning`,
    description,
    path: `/puzzle/${day.date}/`,
    body: parts.join('\n'),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: `ClueLux #${n} answer: ${word}`,
      datePublished: day.date,
      dateModified: day.date,
      image: `${SITE}/og-image.png`,
      mainEntityOfPage: `${SITE}/puzzle/${day.date}/`,
      author: { '@type': 'Organization', name: 'ClueLux' },
      publisher: { '@type': 'Organization', name: 'ClueLux', logo: { '@type': 'ImageObject', url: `${SITE}/icons/icon-512.png` } },
    },
  });
}

function hubPage(days) {
  const byMonth = new Map();
  for (const d of days) {
    const m = monthLabel(d.date);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(d);
  }
  const sections = [...byMonth.entries()].map(([m, list]) =>
    `<h2>${esc(m)}</h2>\n<ul class="days">\n${list.map((d) => `<li><a href="/puzzle/${d.date}/">#${gameNumber(d.date)} · ${esc(prettyShort(d.date))} – ${esc(d.word.toUpperCase())}</a></li>`).join('\n')}\n</ul>`).join('\n');
  const body = `<p class="crumbs"><a href="/">ClueLux</a> › Past answers</p>
<h1>ClueLux past answers</h1>
<p>Every finished ClueLux puzzle, newest first. Each page shows the answer, all of the clues, what the word means and an example sentence. Today's answer is never listed until the day is over.</p>
${days.length ? sections : '<p>The first answers will appear here soon.</p>'}
<p><a class="btn" href="/">Play today's puzzle</a></p>`;
  return layout({
    title: 'ClueLux Past Answers – Every Daily Word, Clue and Meaning',
    description: `Answers, clues and meanings for every finished ClueLux daily word puzzle${days.length ? `, from #${gameNumber(days[days.length - 1].date)} to #${gameNumber(days[0].date)}` : ''}.`,
    path: '/puzzle/',
    body,
  });
}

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
<p>Most word games reward luck with letters. ClueLux is built around learning: each clue points toward the meaning of the word, so you finish knowing something new. After every game you see the meaning, an example sentence and where the word comes from.</p>
<h2>A new word every day</h2>
<p>A new puzzle arrives every day at midnight Eastern Time. Keep your streak going by playing on consecutive days, and share your result with friends. You can play without making an account. Browse earlier puzzles in the <a href="/puzzle/">past answers</a> list.</p>
<h2>Your privacy</h2>
<p>You do not need an account to play. To count roughly how many people play each day, your device creates a random ID that is not linked to your name or email, and it is deleted after a few days.</p>
<h2>Get in touch</h2>
<p>Questions, ideas or a word you would love to see? Email <a href="mailto:hello@cluelux.com">hello@cluelux.com</a> or find us on Instagram at <a href="https://instagram.com/playcluelux" rel="noopener">@playcluelux</a>.</p>
<p><a class="btn" href="/">Play today's puzzle</a></p>`;
  return layout({
    title: 'About ClueLux – A Daily Word Puzzle Where the Clues Light the Way',
    description: 'ClueLux is a daily word puzzle. Guess one word in six tries, unlock clues as you go, and learn what the word means and where it comes from.',
    path: '/about/',
    body,
  });
}

function sitemap(days) {
  const urls = [
    { loc: `${SITE}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${SITE}/about/`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${SITE}/puzzle/`, changefreq: 'daily', priority: '0.7' },
    ...days.map((d) => ({ loc: `${SITE}/puzzle/${d.date}/`, lastmod: d.date, changefreq: 'never', priority: '0.6' })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`;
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
  const last = shift(todayET(), -1); // yesterday: the newest finished day
  const days = [];
  const skipped = [];
  for (let d = LAUNCH; d <= last; d = shift(d, 1)) {
    const data = await fetchDay(d);
    if (isRealWord(data) && data.date === d) days.push({ ...data, date: d });
    else skipped.push(d);
    await new Promise((r) => setTimeout(r, 120)); // one request at a time, gently
  }
  days.sort((a, b) => (a.date < b.date ? 1 : -1)); // newest first

  for (let i = 0; i < days.length; i++) {
    const next = days[i - 1]?.date; // newer
    const prev = days[i + 1]?.date; // older
    await write(`puzzle/${days[i].date}/index.html`, puzzlePage(days[i], prev, next));
  }
  await write('puzzle/index.html', hubPage(days));
  await write('about/index.html', aboutPage());
  await write('sitemap.xml', sitemap(days));

  // Homepage: fill the plain-HTML fallback (what a crawler sees before JavaScript runs)
  const indexFile = path.join(DIST, 'index.html');
  if (existsSync(indexFile)) {
    const recent = days.slice(0, 7).map((d) => `<li><a href="/puzzle/${d.date}/">#${gameNumber(d.date)} · ${esc(prettyShort(d.date))}: ${esc(d.word.toUpperCase())}</a></li>`).join('');
    const html = await readFile(indexFile, 'utf8');
    await writeFile(indexFile, html.replace('<!--RECENT_PUZZLES-->', recent));
  }

  console.log(`[seo] wrote ${days.length} puzzle pages, hub, about, sitemap (${days.length + 3} URLs).`);
  if (skipped.length) console.warn(`[seo] skipped ${skipped.length} day(s) with no usable word: ${skipped.slice(0, 10).join(', ')}${skipped.length > 10 ? '...' : ''}`);
}

main().catch((err) => {
  // Never fail the site build because of SEO pages.
  console.warn('[seo] failed, site build continues:', err);
});
