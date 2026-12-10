/*
 * build-data.mjs — the lit "Working Papers" archive pipeline.
 * ===========================================================================
 * Archives the UNPUBLISHED working papers / pre-prints (SSRN, NBER, arXiv,
 * OSF) of every author already listed in "The Lit" (stouras.com/lit/),
 * and writes them as a static JSON dataset into lit/data-workingpapers/,
 * which the page merges at runtime exactly like the FT50 catalog and the
 * satellite shards (a "Working Papers" journal type; see index.html). No
 * server, no database.
 *
 * WHY A SEPARATE DATASET.  Working papers of every listed author (and every
 * future author) are a large, ever-growing corpus. Keeping them in their own
 * data-workingpapers/ directory — structured identically to a satellite shard
 * — keeps the main dataset lean and lets this archive be lifted out into a
 * dedicated `lit-data-workingpapers` GitHub-Pages repo the day it approaches
 * the 1 GB Pages limit, by moving the folder and flipping ONE constant
 * (WP_DATA_BASE in index.html) from './data-workingpapers/' to
 * '/lit-data-workingpapers/data/'. See _HOW-IT-WORKS.md.
 *
 * WHAT COUNTS AS A WORKING PAPER (deliberately conservative — "genuinely
 * unpublished only"):
 *   • an OpenAlex work of type `preprint` by one of the listed authors,
 *   • hosted on a repository we recognise and can link to (SSRN / NBER /
 *     arXiv / OSF — same host validators as the pre-print feature),
 *   • whose title does NOT already appear in the published catalog, and
 *   • which OpenAlex does not also place in a journal (no published version).
 * A paper that later gets published simply drops out on the next crawl (its
 * title starts matching the published catalog) — and the published record's
 * own "Pre-print (Open Access)" link takes over.
 *
 * HOW IT STAYS POLITE AND SLOW (built to fill over WEEKS, not minutes).
 * OpenAlex is the only API this pipeline calls. Every request is paced
 * (WP_PACE_MS, default 1.5 s — far under the polite-pool ceiling), honours
 * Retry-After, and backs off exponentially on 429/403; each scheduled run
 * does only a small, bounded slice of authors (WP_MAX_AUTHORS) and checkpoints
 * after every author, so the two workflows
 * (.github/workflows/lit-workingpapers-{update-data,backfill}.yml) grow the
 * archive gently across many runs over a month. Progress lives in
 * data-workingpapers/_authors.json (name -> {oaid, ts, done}), so a run always
 * resumes where the last one stopped and never re-crawls a fresh author.
 *
 * AUTHOR PRIORITY (per the site owner): authors who published in Management
 * Science, M&SOM or POM in the last 15 years are crawled FIRST, then the rest
 * of the catalog (newest-active first), then everyone is periodically
 * re-crawled (WP_REFRESH_DAYS) to pick up new working papers.
 *
 * Offline smoke test (no network, uses ./mock/ fixtures):
 *   WP_MOCK=1 node build-data.mjs         # writes ./_mock-out/
 *   node selftest.mjs                      # asserts on the mock output + helpers
 *
 * Node 20+ only (global fetch). No npm dependencies on purpose.
 * ===========================================================================
 */

import { readFile, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickPreprint, preprintFromDoi, canonPreprint } from '../_scraper/build-data.mjs';
import { normTitle } from '../_scraper/ec-pages.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK = process.env.WP_MOCK === '1';
const MOCK_DIR = join(__dirname, 'mock');

// Output dir. Mock runs write to a scratch dir so a smoke test can never
// pollute the live archive (in particular its _authors.json crawl cursor).
const DATA_DIR = process.env.WP_DATA_DIR
  || (MOCK ? resolve(__dirname, '_mock-out') : resolve(__dirname, '..', 'data-workingpapers'));

// The published catalogs to (a) enumerate authors from and (b) exclude
// already-published titles against. The native eight-source catalog and the
// FT50 catalog both live in this repo; the ABS satellite shards live in
// sibling repos not checked out here, so a working paper published only in an
// ABS-shard journal is not excluded — an accepted edge (it re-drops the day
// that title is seen in a catalog this pipeline can read).
const CATALOG_DIRS = (process.env.WP_CATALOG_DIRS
  || [resolve(__dirname, '..', 'data'), resolve(__dirname, '..', 'data-ft50')].join(','))
  .split(',').map(s => s.trim()).filter(Boolean);

const MAILTO = process.env.WP_MAILTO || 'kstouras+litwp@gmail.com'; // distinct OpenAlex quota identity
const PULL_DATE = process.env.WP_PULL_DATE || new Date().toISOString().slice(0, 10);
const THIS_YEAR = parseInt(PULL_DATE.slice(0, 4), 10);

// ── Tunables (every default errs gentle — this is a month-long backfill) ─────
const PACE_MS = parseInt(process.env.WP_PACE_MS || '1500', 10);       // between OpenAlex calls
const MAX_AUTHORS = parseInt(process.env.WP_MAX_AUTHORS || '120', 10); // authors per run
const BUDGET_MS = parseInt(process.env.WP_BUDGET_MS || String(40 * 60 * 1000), 10); // wall-clock ceiling
const REFRESH_DAYS = parseInt(process.env.WP_REFRESH_DAYS || '45', 10); // re-crawl a done author after N days
const PRIORITY_YEARS = parseInt(process.env.WP_PRIORITY_YEARS || '15', 10); // MS/MSOM/POM recency window
const PRIORITY_KEYS = new Set((process.env.WP_PRIORITY_KEYS || 'ms,msom,pom').split(',').map(s => s.trim()));
const MAX_ABSTRACT = 4000;         // chars; keeps the files bounded
const WP_RECENT_CAP = 1000;        // recent.json is fetched with the page
export const WP_RECENT_WINDOW_DAYS = 90; // recent-counts.json window (page shows 4 weeks)
const MAX_SAMPLE_DOIS = 4;         // per author, for OpenAlex ID resolution
const MIN_YEAR = parseInt(process.env.WP_MIN_YEAR || '1990', 10); // preprint year floor
const MAX_THROTTLE = 8;            // consecutive OpenAlex waits before giving the run up

// The repositories we archive, each a "journal" (JKey) on the page. Hosts
// pickPreprint/preprintFromDoi classify but that we deliberately DON'T archive
// here (bioRxiv/medRxiv/cshl — life-sciences, off-topic for this catalog) map
// to no key and are skipped.
export const WP_SOURCES = {
  'wp-ssrn':  { name: 'SSRN Working Papers', publisher: 'SSRN' },
  'wp-nber':  { name: 'NBER Working Papers', publisher: 'NBER' },
  'wp-arxiv': { name: 'arXiv Pre-prints',    publisher: 'arXiv' },
  'wp-osf':   { name: 'OSF Pre-prints',      publisher: 'OSF' },
};
const HOST_TO_KEY = { ssrn: 'wp-ssrn', nber: 'wp-nber', arxiv: 'wp-arxiv', osf: 'wp-osf' };

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function loadJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

export function stripAccents(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }
export function normName(s) { return stripAccents(s).toLowerCase().replace(/\s+/g, ' ').trim(); }

// Some publishers deposit titles/abstracts with HTML/XML markup, which OpenAlex
// passes through HTML-entity-encoded (and occasionally DOUBLE-encoded). Entity
// decoding + markup stripping + the trailing-separator trim now live in the
// shared lit/_scraper/_entities.mjs — this pipeline's cleanText was the
// reference implementation, promoted there so all six pipelines decode the same
// way. cleanTitle = cleanText + the LIT-260725-YWTL trim.
import { cleanText, titleText as cleanTitle, stripPageFurniture } from '../_scraper/_entities.mjs';
export { cleanText, cleanTitle };

// GitHub hard-rejects any pushed file ≥ 100 MiB — papers-wp-arxiv.json crossed
// it on 2026-08-01 and every crawl's push was rejected from then on (the
// archive froze while lastPull kept advancing, because only no-progress runs
// could still push). So each repository's papers file is now written in PART
// files each safely under the limit (papers-wp-arxiv.json, papers-wp-arxiv-2
// .json, …) via the shared chunked-JSON helpers; the manifest lists the parts
// in `files` (with `file` still the first part, for old readers) and the page
// fetches them all. See lit/_scraper/_chunked-json.mjs.
import { readChunkedJson, writeChunkedJson, CHUNK_CAP_BYTES } from '../_scraper/_chunked-json.mjs';
const FILE_CAP_BYTES = parseInt(process.env.WP_FILE_CAP_BYTES || String(CHUNK_CAP_BYTES), 10);

// Chunk-aware read/write of one repository's rows, shared with the submission
// ingest (ingest-submissions.mjs) so the two writers can never disagree on the
// on-disk layout. Returns the part file NAMES (not paths) it wrote, in order.
export async function loadWpRows(dir, key) {
  return readChunkedJson(join(dir, `papers-${key}.json`), []);
}
export async function writeWpRows(dir, key, rows, cap = FILE_CAP_BYTES) {
  const files = await writeChunkedJson(join(dir, `papers-${key}.json`), rows, cap);
  return files.map((f) => basename(f));
}

// OpenAlex stores abstracts as an inverted index {word: [positions]}.
export function invertAbstract(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const words = [];
  for (const [w, positions] of Object.entries(inv)) {
    for (const p of positions) if (Number.isInteger(p)) words[p] = w;
  }
  return words.join(' ').replace(/\s+/g, ' ').trim();
}

// A last-name token + first initial, for disambiguating an author within one
// paper's authorship list. ("Barış Ata" -> {last:'ata', initial:'b'}).
export function nameParts(name) {
  const toks = normName(name).split(' ').filter(Boolean);
  if (!toks.length) return null;
  return { last: toks[toks.length - 1].replace(/[^a-z]/g, ''), initial: (toks[0][0] || '') };
}

// ── The published catalog: author index + published-title set ───────────────
// Reads each catalog dir's sources.json + papers-*.json once, pulling only the
// few fields we need, then discards the rows (memory stays bounded even across
// the ~200 MB FT50 catalog).
export async function loadCatalog(dirs, opts = {}) {
  const publishedTitles = new Set();
  const authors = new Map(); // normName -> {name, journals:Set, latestYear, priority, sampleDois:[]}
  const byTitle = new Map(); // opts.index: normTitle -> [{doi, last:Set<lastName>, year}] (published papers)
  const allDois = new Set(); // opts.index: every published paper's bare lowercase DOI
  const cutoff = THIS_YEAR - PRIORITY_YEARS;
  for (const dir of dirs) {
    const sources = await loadJson(join(dir, 'sources.json'), []);
    if (!Array.isArray(sources)) continue;
    for (const s of sources) {
      const rows = [];
      for (const file of s.files || [s.file || `papers-${s.key}.json`]) {
        rows.push(...JSON.parse(await readFile(join(dir, file), 'utf8')));
      }
      if (!Array.isArray(rows)) continue;
      const jkey = s.key;
      for (const p of rows) {
        const nt = normTitle(p.Title || '');
        if (nt) publishedTitles.add(nt);
        const year = parseInt(p.Year, 10) || 0;
        const isPriority = PRIORITY_KEYS.has(jkey) && year >= cutoff;
        const names = String(p.Authors || '').split(',').map(x => x.trim()).filter(Boolean);
        const dois = [];
        const doi = String(p.DOI || '').replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
        if (doi) dois.push(doi);
        for (const name of names) {
          const nk = normName(name);
          if (!nk) continue;
          let a = authors.get(nk);
          if (!a) { a = { name, journals: new Set(), latestYear: 0, priority: false, sampleDois: [] }; authors.set(nk, a); }
          if (p.Journal) a.journals.add(p.Journal);
          if (year > a.latestYear) a.latestYear = year;
          if (isPriority) a.priority = true;
          if (doi && a.sampleDois.length < MAX_SAMPLE_DOIS && !a.sampleDois.includes(doi)) a.sampleDois.push(doi);
        }
        if (opts.index && doi) allDois.add(doi);
        if (opts.index && nt && doi) {
          const lasts = new Set();
          for (const name of names) { const np = nameParts(name); if (np && np.last) lasts.add(np.last); }
          let arr = byTitle.get(nt);
          if (!arr) { arr = []; byTitle.set(nt, arr); }
          arr.push({ doi, last: lasts, year, title: p.Title, authors: p.Authors });
        }
      }
      if (opts.log) console.log(`  catalog: ${dir.split('/').pop()}/${s.key}: ${rows.length} papers`);
    }
  }
  return { publishedTitles, authors, byTitle, dois: allDois };
}

// Does a working-paper record correspond to a PUBLISHED paper in the catalog?
// Returns the matched published paper's { doi, last, year } or null. Mirrors the
// pre-print matcher's discipline so a same-title different paper isn't linked:
// an exact normalized-title match + shared author surnames (two, or one when
// either side is single-author) + a plausible year (the published version is
// same-year-or-later than the working paper, within a sane window). `byTitle`
// comes from loadCatalog(dirs, {index:true}). Renamed titles additionally need
// the complete author set and high overlap; ambiguous candidates are retained.
// Index title variants by author once, so reconciliation scales to the full archive.
export function titleWords(title) {
  return new Set(stripAccents(cleanTitle(title)).toLowerCase().match(/[a-z0-9]+/g) || []);
}
export function titleSimilarity(a, b) {
  const x = titleWords(a), y = titleWords(b);
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return x.size + y.size ? 2 * shared / (x.size + y.size) : 0;
}
export function publishedCandidates(rec, byTitle) {
  if (!byTitle.authorIndex) {
    const index = new Map();
    for (const list of byTitle.values()) for (const c of list) {
      for (const last of c.last) {
        if (!index.has(last)) index.set(last, []);
        index.get(last).push(c);
      }
    }
    byTitle.authorIndex = index;
  }
  const lasts = new Set(String(rec.Authors || '').split(/[,;]/).map(n => nameParts(n)?.last).filter(Boolean));
  const candidates = new Map();
  const recNorm = normTitle(rec.Title);
  const recWords = titleWords(rec.Title);
  const year = parseInt(rec.Year, 10) || 0;
  const rarest = [...lasts].sort((a,b) => (byTitle.authorIndex.get(a)?.length || 0) - (byTitle.authorIndex.get(b)?.length || 0))[0];
  const pool = [...(byTitle.get(recNorm) || []), ...(byTitle.authorIndex.get(rarest) || [])];
  for (const c of pool) {
    if (candidates.has(c.doi)) continue;
    if (year && c.year && (c.year < year - 1 || c.year - year > 15)) continue;
    let shared = 0;
    for (const l of lasts) if (c.last.has(l)) shared++;
    const exact = recNorm === (c.normalizedTitle ??= normTitle(c.title));
    const need = lasts.size <= 1 || c.last.size <= 1 ? 1 : 2;
    if (shared < need) continue;
    // Renamed titles require the complete author surname set on both versions.
    const sameAuthors = shared === lasts.size && shared === c.last.size;
    if (!exact && !sameAuthors) continue;
    const words = c.words ??= titleWords(c.title);
    let commonWords = 0;
    for (const w of recWords) if (words.has(w)) commonWords++;
    const score = exact ? 1 : 2 * commonWords / (recWords.size + words.size || 1);
    if (exact || (sameAuthors && lasts.size >= 2 && recNorm.length >= 30 && score >= 0.65))
      candidates.set(c.doi, { ...c, score, exact });
  }
  return [...candidates.values()].sort((a,b) => b.score - a.score);
}
export function isSupportingDocument(title) {
  return /\b(appendix|appendices|supplement|supplementary|slides|presentation|correction|corrigendum|erratum|retraction|retracted|reply|comment on|additional (?:results|proofs|material)(?: and extensions)? (?:for|to) (?:the )?paper|(?:online|electronic) companion|e-companion)\b/i.test(title || '');
}
// Verified renamed version; the SSRN author metadata corrupts Jonasson's name.
const VERIFIED_VERSIONS = new Map(Object.entries(JSON.parse(await readFile(join(__dirname, 'verified-versions.json'), 'utf8'))));

// Repository URLs identify the source manuscript even when an imported DOI is wrong.
function sourceVersionDOI(rec) {
  try {
    const u = new URL(rec.Preprint), host = u.hostname.toLowerCase();
    if (/(^|\.)ssrn\.com$/.test(host)) {
      const id = u.searchParams.get('abstract_id') || u.searchParams.get('abstractid') || u.searchParams.get('abstract') || u.pathname.match(/\/abstract=(\d+)/i)?.[1];
      return /^\d+$/.test(id || '') ? '10.2139/ssrn.' + id : '';
    }
    if (/(^|\.)nber\.org$/.test(host)) {
      const id = u.pathname.match(/\/papers\/(w\d+)/i)?.[1];
      return id ? '10.3386/' + id.toLowerCase() : '';
    }
    if (/(^|\.)arxiv\.org$/.test(host)) {
      const id = u.pathname.match(/^\/(?:abs|pdf)\/(.+)$/i)?.[1]?.replace(/\.pdf$/i, '').replace(/v\d+$/i, '');
      return id ? '10.48550/arxiv.' + id.toLowerCase() : '';
    }
  } catch {}
  return String(rec.DOI || '').replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
}

export function matchPublished(rec, byTitle) {
  if (!rec || !byTitle || isSupportingDocument(rec.Title)) return null;
  const verified = VERIFIED_VERSIONS.get('url:' + canonPreprint(rec.Preprint || ''))
    || VERIFIED_VERSIONS.get(sourceVersionDOI(rec));
  // Reviewed satellite publications need not be in the crawler's local catalogs.
  if (verified) return { ...verified, score: titleSimilarity(rec.Title, verified.title), exact: false, verified: true };
  if (isSupportingDocument(rec.Title)) return null;
  const candidates = publishedCandidates(rec, byTitle).filter(c => !isSupportingDocument(c.title)
    && !(/\bunsupervised\b/i.test(rec.Title) && /\bsupervised\b/i.test(c.title))
    && !(/\bsupervised\b/i.test(rec.Title) && /\bunsupervised\b/i.test(c.title)));
  const stem = t => String(t).includes(':') ? normTitle(String(t).split(':')[0]) : '';
  const confident = candidates.filter(c => c.exact || c.score >= 0.9 ||
    (c.last.size >= 3 && c.score >= 0.72 && stem(rec.Title).length >= 18 &&
     stem(rec.Title) === stem(c.title)));
  
  // Never choose arbitrarily between multiple published articles.
  return confident.length === 1 && confident[0] === candidates[0] && (!candidates[1] || candidates[0].score - candidates[1].score >= 0.05)
    ? confident[0] : null;
}

// Crawl order: never-crawled priority authors first, then never-crawled
// others, then the stalest previously-done authors due a refresh — each tier
// newest-active first. Returns at most `limit` names to crawl this run.
export function orderAuthors(authors, cache, limit, pullDate = PULL_DATE, refreshDays = REFRESH_DAYS) {
  const today = new Date(pullDate + 'T00:00:00').getTime();
  const dueForRefresh = (c) => {
    if (!c || !c.done) return true;
    const t = new Date((c.ts || '1970-01-01') + 'T00:00:00').getTime();
    return isNaN(t) || (today - t) / 86400000 >= refreshDays;
  };
  const rows = [];
  for (const [nk, a] of authors) {
    const c = cache[nk];
    if (c && c.done && !dueForRefresh(c)) continue; // fresh — skip
    rows.push({ nk, a, neverCrawled: !c || !c.done });
  }
  rows.sort((x, y) =>
    (Number(y.a.priority) - Number(x.a.priority)) ||       // MS/MSOM/POM last 15y first
    (Number(y.neverCrawled) - Number(x.neverCrawled)) ||   // then never-crawled before refreshes
    (y.a.latestYear - x.a.latestYear) ||                   // then most-recently-active
    (x.nk < y.nk ? -1 : x.nk > y.nk ? 1 : 0));
  return rows.slice(0, limit);
}

// ── OpenAlex access (paced, backing off, mockable) ──────────────────────────
let throttleStreak = 0;
async function oaGet(url) {
  if (MOCK) return mockOaGet(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': `lit-workingpapers/1.0 (mailto:${MAILTO})` }, signal: ctrl.signal });
    if (!res.ok) {
      const ra = parseInt(res.headers.get('retry-after') || '', 10);
      return { ok: false, status: res.status, retryAfter: isNaN(ra) ? 0 : ra };
    }
    return { ok: true, status: 200, json: await res.json() };
  } catch {
    return { ok: false, status: 0, retryAfter: 0 };
  } finally {
    clearTimeout(timer);
  }
}

// One OpenAlex GET with the polite pacing + patient backoff the month-long
// backfill relies on. Returns the parsed body, or null when OpenAlex stays
// unavailable long enough that the run should stop and resume next schedule.
async function oaGetPatient(url, deadline) {
  for (;;) {
    if (Date.now() > deadline) return null;
    const r = await oaGet(url);
    if (r.ok) { throttleStreak = 0; await sleep(PACE_MS); return r.json; }
    // 429/403/5xx/timeout: wait (Retry-After, or escalating 30s·2^n up to
    // ~10 min) and retry, so a transient throttle never loses the run — but
    // give up after MAX_THROTTLE consecutive waits (OpenAlex is out for now).
    throttleStreak++;
    if (throttleStreak > MAX_THROTTLE) return null;
    const backoff = Math.min(r.retryAfter * 1000 || 0, 600000) || Math.min(30000 * 2 ** (throttleStreak - 1), 600000);
    console.log(`  openalex ${r.status || 'timeout'} — waiting ${Math.round(backoff / 1000)}s (streak ${throttleStreak}/${MAX_THROTTLE})`);
    await sleep(backoff);
  }
}

function oaId(url) {
  const m = String(url || '').match(/(A\d{5,})/);
  return m ? m[1] : '';
}

// Resolve an author's OpenAlex ID from a paper we KNOW they wrote: fetch that
// DOI's authorships and pick the one whose surname+initial match. High-
// precision (uses the trusted catalog to disambiguate a common name); returns
// '' when no sample DOI resolves cleanly.
async function resolveAuthorId(author, deadline) {
  const target = nameParts(author.name);
  if (!target || !target.last) return { oaid: '', attempted: true };
  for (const doi of author.sampleDois) {
    const body = await oaGetPatient(
      'https://api.openalex.org/works?filter=doi:' + encodeURIComponent(doi) +
      '&select=authorships&per-page=1&mailto=' + encodeURIComponent(MAILTO), deadline);
    if (body === null) return { oaid: '', attempted: false }; // OpenAlex out — don't burn the author
    const auths = (((body && body.results) || [])[0] || {}).authorships || [];
    const hits = [];
    for (const a of auths) {
      const cand = nameParts((a.author && a.author.display_name) || '');
      if (cand && cand.last === target.last && (!target.initial || !cand.initial || cand.initial === target.initial)) {
        const id = oaId(a.author && a.author.id);
        if (id) hits.push(id);
      }
    }
    if (hits.length === 1) return { oaid: hits[0], attempted: true }; // unambiguous
  }
  return { oaid: '', attempted: true };
}

// Enumerate an author's pre-print works (cursor-paginated). Returns null if
// OpenAlex went out mid-enumeration (so the caller leaves the author for next
// run instead of recording a partial crawl).
async function enumeratePreprints(oaid, deadline) {
  const out = [];
  let cursor = '*';
  const select = 'id,doi,title,display_name,publication_year,authorships,primary_location,best_oa_location,locations,abstract_inverted_index,cited_by_count';
  for (let page = 0; page < 40 && cursor; page++) { // 40×200 = 8k preprints/author ceiling
    const url = 'https://api.openalex.org/works?filter=' +
      encodeURIComponent(`author.id:${oaid},type:preprint,from_publication_date:${MIN_YEAR}-01-01`) +
      '&per-page=200&cursor=' + encodeURIComponent(cursor) +
      '&select=' + select + '&mailto=' + encodeURIComponent(MAILTO);
    const body = await oaGetPatient(url, deadline);
    if (body === null) return null;
    for (const w of body.results || []) out.push(w);
    cursor = body.meta && body.meta.next_cursor;
    if (!(body.results || []).length) break;
  }
  return out;
}

// True when OpenAlex places this "preprint" work in an actual journal too —
// i.e. it has been published, so it is NOT an unpublished working paper.
function looksPublished(work) {
  const locs = [work.primary_location, work.best_oa_location, ...(work.locations || [])];
  for (const l of locs) {
    const src = l && l.source;
    if (src && (src.type === 'journal' || src.type === 'conference') && src.display_name &&
        !/ssrn|arxiv|nber|working paper|preprint|research papers in economics|repec|osf/i.test(src.display_name)) {
      return true;
    }
  }
  return false;
}

// Turn one OpenAlex pre-print work into a page-ready record, or null if it is
// not a recognised/archivable working paper. Pure (no network) → unit-tested.
export function wpRecordFromWork(work, publishedTitles) {
  if (!work || !work.title) return null;
  // Strip any publisher HTML markup BEFORE the exclusion check: normTitle keeps
  // letters, so an un-stripped "<span>" would leak "span" into the normalized
  // title and stop a genuinely-published paper from matching the catalog.
  const title = cleanTitle(work.title);
  if (!title) return null;
  const nt = normTitle(title);
  if (nt && publishedTitles && publishedTitles.has(nt)) return null; // already in the published catalog
  if (looksPublished(work)) return null;                             // OpenAlex says it's published

  const urls = [];
  for (const l of [work.primary_location, work.best_oa_location, ...(work.locations || [])]) {
    if (l) urls.push(l.landing_page_url, l.pdf_url);
  }
  const pick = pickPreprint(urls) || preprintFromDoi(work.doi);
  if (!pick) return null;
  const key = HOST_TO_KEY[pick.s];
  if (!key) return null; // a host we classify but don't archive here (e.g. bioRxiv)

  const authorships = work.authorships || [];
  const authors = authorships.map(a => (a.author && a.author.display_name) || '').filter(Boolean);
  const affils = authorships
    .map(a => ((a.institutions || [])[0] || {}).display_name || '')
    .filter(Boolean);
  const year = parseInt(work.publication_year, 10);
  const rec = {
    Title: title,
    Authors: authors.join(', '),
    Affiliations: [...new Set(affils)].join('; '),
    DOI: work.doi || '',
    Volume: '', Issue: '', Page: '',
    Year: year ? String(year) : '',
    Status: 'Working paper',
    Abstract: stripPageFurniture(cleanText(invertAbstract(work.abstract_inverted_index))).slice(0, MAX_ABSTRACT),
    Journal: WP_SOURCES[key].name,
    JKey: key,
    Preprint: canonPreprint(pick.u),
    PreprintSrc: pick.s,
  };
  if (Number.isInteger(work.cited_by_count) && work.cited_by_count > 0) rec.CitedBy = work.cited_by_count;
  return rec;
}

// The EXACT tally behind the page's "… working papers added in the last 4
// weeks", as a per-repository × per-day map. recent.json is capped (it ships
// with every page load) and this archive is built by a bulk backfill that
// stamps tens of thousands of rows in a day, so a count taken from those rows
// under-reports by an order of magnitude; this companion is never capped and
// stays ~1 KB. Keyed by JKey (wp-ssrn/wp-nber/wp-arxiv/wp-osf), the key the
// page's journal scope is expressed in. Written by BOTH archive writers (the
// crawler here and regroupAndWrite in ingest-submissions.mjs) — keep in sync,
// like the recent.json emission itself.
export function buildWpRecentCounts(rows, pullDate) {
  const cutoff = new Date(pullDate + 'T00:00:00');
  cutoff.setDate(cutoff.getDate() - WP_RECENT_WINDOW_DAYS);
  const cutoffDay = cutoff.toISOString().slice(0, 10);
  const days = {};
  let total = 0;
  for (const r of rows) {
    const ds = r['Date Added'];
    const k = r.JKey || '';
    if (!ds || !k || String(ds) < cutoffDay) continue;
    const perDay = days[k] || (days[k] = {});
    perDay[ds] = (perDay[ds] || 0) + 1;
    total++;
  }
  // Deterministic (sorted) so an unchanged archive produces identical bytes and
  // therefore no needless commit.
  const sorted = {};
  for (const k of Object.keys(days).sort()) {
    const perDay = {};
    for (const d of Object.keys(days[k]).sort()) perDay[d] = days[k][d];
    sorted[k] = perDay;
  }
  return { generated: pullDate, windowDays: WP_RECENT_WINDOW_DAYS, total, days: sorted };
}

// Dedup key for a working paper (co-authored papers surface once per author).
export function recKey(r) {
  const doi = String(r.DOI || '').replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
  return doi || ('u:' + (r.Preprint || '').toLowerCase());
}

// ── same-paper duplicate collapse ───────────────────────────────────────────
// recKey dedupes REGISTRATIONS, not works: authors post the same working paper
// several times (a revised SSRN posting mints a fresh abstract id + DOI; the
// same paper also lives on both SSRN and arXiv as two OpenAlex works), so the
// archive can list one paper under several keys. Two archive rows are the SAME
// working paper when their fully-collapsed titles are identical (≥ 15 chars,
// so short generic titles can't match) AND they share an author surname (both
// sides must list authors). No year window: a working paper revised years
// later is still the same paper. The newest/fullest posting is kept — across
// hosts too — and the dropped row's "Date Added"/enrichment folds in.
const WP_HOST_PRIORITY = { 'wp-ssrn': 4, 'wp-arxiv': 3, 'wp-nber': 2, 'wp-osf': 1 };
function wpDupTitleKey(title) {
  const k = normTitle(title);
  return k.length >= 15 ? k : '';
}
function wpSurnames(authors) {
  return String(authors || '').split(/[,;]/).map((a) => {
    const parts = stripAccents(String(a)).toLowerCase()
      .replace(/[^a-z ]+/g, ' ').trim().split(/\s+/);
    return parts[parts.length - 1] || '';
  }).filter((s) => s.length > 1);
}
export function wpSameWork(r1, r2) {
  if (!wpDupTitleKey(r1.Title) || wpDupTitleKey(r1.Title) !== wpDupTitleKey(r2.Title)) return false;
  const sa = wpSurnames(r1.Authors), sb = wpSurnames(r2.Authors);
  if (!sa.length || !sb.length) return false;
  const set = new Set(sa);
  return sb.some((s) => set.has(s));
}
function wpDupRank(r) {
  return (parseInt(r.Year, 10) || 0) * 1e6 +
    (String(r.Abstract || '').trim() ? 1e5 : 0) +
    Math.min(r.CitedBy || 0, 9999) * 10 +
    (WP_HOST_PRIORITY[r.JKey] || 0);
}
// Collapse duplicate postings in the archive map (keyed rows). Mutates byKey;
// returns the number of rows dropped. Deterministic + idempotent, and safe
// against the crawler re-adding a dropped posting: the re-crawled row collapses
// again before anything is written.
export function collapseWpDuplicates(byKey) {
  const byTitle = new Map();
  for (const [k, r] of byKey) {
    const t = wpDupTitleKey(r.Title);
    if (!t) continue;
    const g = byTitle.get(t);
    if (g) g.push(k); else byTitle.set(t, [k]);
  }
  let droppedCount = 0;
  for (const keys of byTitle.values()) {
    if (keys.length < 2) continue;
    let merged = true;
    while (merged) { // re-scan after each merge so 3+-row groups fully settle
      merged = false;
      for (let i = 0; i < keys.length && !merged; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          const ri = byKey.get(keys[i]), rj = byKey.get(keys[j]);
          if (!ri || !rj || !wpSameWork(ri, rj)) continue;
          const keepJ = wpDupRank(rj) > wpDupRank(ri) ||
            (wpDupRank(rj) === wpDupRank(ri) && keys[j] > keys[i]);
          const keep = keepJ ? rj : ri, drop = keepJ ? ri : rj;
          // Fold the dropped posting in: the earliest archive date is the
          // honest "Date Added", and enrichment must never be lost.
          const da = drop['Date Added'], ka = keep['Date Added'];
          if (da && (!ka || da < ka)) keep['Date Added'] = da;
          for (const f of ['Abstract', 'Affiliations']) {
            if (!String(keep[f] || '').trim() && String(drop[f] || '').trim()) keep[f] = drop[f];
          }
          if ((drop.CitedBy || 0) > (keep.CitedBy || 0)) keep.CitedBy = drop.CitedBy;
          byKey.delete(keepJ ? keys[i] : keys[j]);
          keys.splice(keepJ ? i : j, 1);
          droppedCount++;
          merged = true;
          break;
        }
      }
    }
  }
  return droppedCount;
}

// ── Main ────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`lit working-papers build: ${PULL_DATE}${MOCK ? ' (MOCK)' : ''}; out=${DATA_DIR}`);
  await mkdir(DATA_DIR, { recursive: true });
  const deadline = Date.now() + BUDGET_MS;

  // 1. Author index + published-title exclusion set + title->published-paper
  //    index (for the retire-on-publish sweep in step 3b) from the catalog.
  const { publishedTitles, authors, byTitle } = await loadCatalog(CATALOG_DIRS, { log: true, index: true });
  console.log(`catalog: ${authors.size} distinct authors, ${publishedTitles.size} published titles`);

  // 2. Existing archive (rows keyed by dedup key) + crawl cursor.
  const cache = await loadJson(join(DATA_DIR, '_authors.json'), {});
  const byKey = new Map();
  for (const key of Object.keys(WP_SOURCES)) {
    const rows = await loadWpRows(DATA_DIR, key);
    for (const r of (Array.isArray(rows) ? rows : [])) byKey.set(recKey(r), r);
  }
  console.log(`archive: ${byKey.size} working papers so far; ${Object.keys(cache).length} authors crawled`);

  // 3. This run's slice of authors (priority + resumable order).
  const slice = orderAuthors(authors, cache, MAX_AUTHORS);
  console.log(`crawling up to ${slice.length} author(s) this run (of ${authors.size})`);
  let crawled = 0, foundThisRun = 0, stopped = false;

  for (const { nk, a } of slice) {
    if (Date.now() > deadline) { console.log('  time budget reached — stopping (resumes next run).'); stopped = true; break; }
    let entry = cache[nk] || { name: a.name };
    // Resolve (or reuse) the OpenAlex author ID.
    let oaid = entry.oaid || '';
    if (!oaid) {
      const res = await resolveAuthorId(a, deadline);
      if (!res.attempted) { stopped = true; break; } // OpenAlex out — leave author untouched
      oaid = res.oaid;
      entry.oaid = oaid; // '' recorded so we don't keep retrying an unresolvable name every run
    }
    if (oaid) {
      const works = await enumeratePreprints(oaid, deadline);
      if (works === null) { stopped = true; break; } // OpenAlex out mid-enumeration
      let found = 0;
      for (const w of works) {
        // Keep catalog-title versions until reconciliation transfers their access link.
        const rec = wpRecordFromWork(w, null);
        if (!rec) continue;
        const k = recKey(rec);
        // "Date Added" = the day a row first entered the archive: stamped on a
        // genuinely-new key, PRESERVED across re-crawls (the fresh rec would
        // otherwise clobber it), feeding the page's "Recently added" view via
        // recent.json below. Back-catalog rows crawled before dating began
        // never get one retroactively.
        const prev = byKey.get(k);
        if (!prev) { foundThisRun++; rec['Date Added'] = PULL_DATE; }
        else if (prev['Date Added']) rec['Date Added'] = prev['Date Added'];
        if (!rec.Abstract && prev?.Abstract) rec.Abstract = prev.Abstract;
        byKey.set(k, rec); // refresh (citation counts, abstract) even if seen
        found++;
      }
      entry.found = found;
    }
    entry.done = true;
    entry.ts = PULL_DATE;
    cache[nk] = entry;
    crawled++;
    if (crawled % 20 === 0) { await writeCache(cache); console.log(`  …${crawled} authors, ${foundThisRun} new working papers`); }
  }

  // 3b. Retire working papers that have since been published: drop them from the
  //     archive and record their pre-print link against the PUBLISHED paper's DOI
  //     in the served `submitted-preprints.json` supplement, which the page
  //     overlays onto the published card as its "Pre-print (Open Access)" link.
  //     (Newly-crawled rows can't be published — wpRecordFromWork already drops
  //     those — so this only catches EXISTING rows whose paper appeared in print
  //     since it was archived.)
  const supplement = await loadJson(join(DATA_DIR, 'submitted-preprints.json'), {});
  let supplementChanged = false, retired = 0;
  for (const [k, r] of byKey) {
    const m = matchPublished(r, byTitle);
    if (!m || !r.Preprint) continue;
    if (r.Preprint && (!supplement[m.doi] || supplement[m.doi].u !== r.Preprint)) {
      supplement[m.doi] = { u: r.Preprint, s: r.PreprintSrc || '' };
      supplementChanged = true;
    }
    byKey.delete(k);
    retired++;
  }
  // Verified revised SSRN posting may already be absent from the archive.
  // Seed the published card independently of encountering the old working row.
  if (!MOCK && supplement['10.1002/smj.3256']?.u !== 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3487999') {
    supplement['10.1002/smj.3256'] = {u:'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3487999',s:'ssrn'};
    supplementChanged = true;
  }
  if (retired) console.log(`retired ${retired} now-published working paper(s) → linked as published-paper pre-prints`);

  // 3c. Collapse duplicate postings of the same working paper (re-posted SSRN
  //     versions, the same paper on two hosts) so it is listed exactly once.
  const collapsed = collapseWpDuplicates(byKey);
  if (collapsed) console.log(`collapsed ${collapsed} duplicate posting(s) of already-archived working papers`);

  if (!MOCK && process.env.WP_FULL_ABSTRACTS === '1') {
    const {recoverArchive}=await import('./archive-abstracts.mjs');
    await recoverArchive(byKey.values(),sourceVersionDOI,invertAbstract,MAILTO);
  }
  if (!MOCK) {
    const attempts = await loadJson(join(DATA_DIR, '_abstract-attempts.json'), {});
    const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0,10);
    const missing = [...byKey.values()].filter(r => !r.Abstract && sourceVersionDOI(r) &&
      (!attempts[recKey(r)] || attempts[recKey(r)] < cutoff))
      .sort((a,b) => Number(b.Year || 0) - Number(a.Year || 0));
    let recovered = 0;
    for (const r of missing.slice(0,120)) {
      const doi = sourceVersionDOI(r);
      try {
        const res = await fetch('https://api.crossref.org/works/' + encodeURIComponent(doi) +
          '?mailto=' + encodeURIComponent(MAILTO), {signal: AbortSignal.timeout(6000)});
        if (res.status === 429 || res.status >= 500) break;
        if (res.ok) {
          const m = (await res.json()).message;
          if (m.DOI?.toLowerCase() === doi && m.abstract)
            r.Abstract = stripPageFurniture(cleanText(m.abstract)).slice(0, MAX_ABSTRACT);
        }
        if (!r.Abstract && /^10[.]2139[/]ssrn[.]\d+$/.test(doi)) {
          const id = doi.split('.').at(-1);
          const page = await fetch('https://papers.ssrn.com/sol3/papers.cfm?abstract_id=' + id,
            {signal: AbortSignal.timeout(6000), redirect:'error'});
          if (page.ok) {
            const block = (await page.text()).match(/<div[^>]*class=["'][^"']*\babstract-text\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
            if (block) r.Abstract = stripPageFurniture(cleanText(block)).replace(/^Abstract\s*/i,'').slice(0, MAX_ABSTRACT);
          }
        }
        if (r.Abstract) { recovered++; delete attempts[recKey(r)]; }
        else attempts[recKey(r)] = PULL_DATE;
      } catch { break; }
      await new Promise(resolve => setTimeout(resolve,300));
    }
    await writeJson('_abstract-attempts.json', attempts);
    console.log('Recovered working-paper abstracts:', recovered);
  }

  // 4. Regroup by source and write everything.
  const bySource = {};
  for (const key of Object.keys(WP_SOURCES)) bySource[key] = [];
  for (const r of byKey.values()) if (bySource[r.JKey]) bySource[r.JKey].push(r);
  for (const [source,rows] of Object.entries(bySource)) console.log('Abstract coverage',source,JSON.stringify({total:rows.length,missing:rows.filter(r=>!String(r.Abstract||'').trim()).length}));
  for (const key of Object.keys(bySource)) {
    bySource[key].sort((a, b) => (parseInt(b.Year, 10) || 0) - (parseInt(a.Year, 10) || 0) ||
      (a.Title < b.Title ? -1 : a.Title > b.Title ? 1 : 0));
  }

  const sources = [];
  let total = 0;
  for (const key of Object.keys(WP_SOURCES)) {
    const rows = bySource[key];
    // Chunked write (100 MiB push-limit guard): `file` stays the first part
    // for old readers; `files` lists every part for the page's loader.
    const files = await writeWpRows(DATA_DIR, key, rows);
    total += rows.length;
    if (!rows.length) continue; // manifest lists only non-empty repositories
    const firstYear = rows.reduce((m, r) => Math.min(m, parseInt(r.Year, 10) || m), Infinity);
    sources.push({
      key, name: WP_SOURCES[key].name, publisher: WP_SOURCES[key].publisher,
      file: files[0], files: files.length > 1 ? files : undefined, count: rows.length,
      firstYear: isFinite(firstYear) ? firstYear : undefined,
      workingPaper: true,
    });
  }

  // recent.json: working papers ADDED to the archive recently — rows carrying
  // the "Date Added" stamp (set when a key first enters the archive, here or in
  // the submission ingest), newest-added first. The page merges this into its
  // "Recently added" view (which windows by date client-side), so only dated
  // rows belong; back-catalog rows crawled before dating began carry no date
  // and stay out. Keep in sync with regroupAndWrite in ingest-submissions.mjs.
  const recent = [...byKey.values()]
    .filter(r => r['Date Added'])
    .sort((a, b) => String(b['Date Added']).localeCompare(String(a['Date Added'])) ||
      (parseInt(b.Year, 10) || 0) - (parseInt(a.Year, 10) || 0))
    .slice(0, WP_RECENT_CAP);
  const recentCounts = buildWpRecentCounts([...byKey.values()], PULL_DATE);

  const doneCount = Object.values(cache).filter(c => c && c.done).length;
  const meta = {
    lastPull: PULL_DATE,
    paperCount: total,
    authorCount: doneCount,
    authorsInCatalog: authors.size,
    perSource: Object.fromEntries(sources.map(s => [s.key, s.count])),
    source: 'OpenAlex author works (type:preprint on SSRN/NBER/arXiv/OSF), excluding titles already in the published catalog',
    workingPapers: true,
  };

  await writeJson('sources.json', sources);
  await writeJson('recent.json', recent);
  await writeJson('recent-counts.json', recentCounts);
  await writeJson('meta.json', meta);
  if (supplementChanged) await writeJson('submitted-preprints.json', supplement);
  await writeCache(cache);

  console.log(`done: ${total} working papers across ${sources.length} repo(s) ` +
    `(${sources.map(s => `${s.key}:${s.count}`).join(' ') || 'none yet'}); ` +
    `${doneCount}/${authors.size} authors crawled${stopped ? ' (run stopped early — resumes next schedule)' : ''}.`);
}

async function writeJson(name, data) {
  // Atomic: temp file + rename, so a power-off / disconnect mid-write can never
  // leave a truncated file for a reader or `git add` to pick up.
  const dest = join(DATA_DIR, name);
  const tmp = `${dest}.tmp-${process.pid}`;
  const payload = JSON.stringify(data);
  await writeFile(tmp, payload, 'utf8');
  for (let i = 0; i < 10; i++) {
    try { await rename(tmp, dest); return; }
    catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e;
      await new Promise(r => setTimeout(r, 200 * (i + 1))); // Dropbox/OneDrive/AV lock — retry
    }
  }
  await writeFile(dest, payload, 'utf8'); // last resort: in-place (non-atomic)
}
async function writeCache(cache) { await writeJson('_authors.json', cache); }

// ── Mock network (offline smoke test) ───────────────────────────────────────
// Routes OpenAlex URLs to ./mock/ fixtures:
//   works/doi:<doi>            -> mock/oa-work-<slug(doi)>.json   (authorships)
//   filter=author.id:<Aid>...  -> mock/oa-preprints-<Aid>.json    (results+meta)
async function mockOaGet(rawUrl) {
  const url = decodeURIComponent(rawUrl); // real URLs %-encode the filter colons/commas
  const slug = (s) => s.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  let m = url.match(/filter=doi:([^&]+)/i);
  if (m) {
    const doi = m[1];
    const j = await loadJson(join(MOCK_DIR, `oa-work-${slug(doi)}.json`), null);
    return { ok: true, status: 200, json: j || { results: [] } };
  }
  m = url.match(/author\.id:(A\d+)/i);
  if (m) {
    const j = await loadJson(join(MOCK_DIR, `oa-preprints-${m[1]}.json`), null);
    return { ok: true, status: 200, json: j || { results: [], meta: { next_cursor: null } } };
  }
  return { ok: true, status: 200, json: { results: [], meta: { next_cursor: null } } };
}

if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e); process.exit(1); });
}
