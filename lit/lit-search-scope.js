// Index loaded papers once, then search only the selected journal buckets.
var litJournalPapers = new Map(), litIndexedPaperCount = 0;
var litIndexedPapersRef = null;
var litScopeCacheKey = '', litScopeCacheRows = null;
var litPaperLoads = Object.create(null);

function litIndexPaperBatch(rows) {
  rows.forEach(function (p) {
    (p._jkeys || []).forEach(function (key) {
      if (!litJournalPapers.has(key)) litJournalPapers.set(key, []);
      litJournalPapers.get(key).push(p);
    });
  });
  litIndexedPaperCount += rows.length;
  litIndexedPapersRef = allPapers;
  litScopeCacheRows = null;
}

function litPapersInScope() {
  if (!journalScope) return allPapers;
  // Also handle data inserted by future consumers outside the usual loaders.
  if (litIndexedPapersRef !== allPapers || litIndexedPaperCount !== allPapers.length) {
    litJournalPapers.clear(); litIndexedPaperCount = 0;
    litIndexPaperBatch(allPapers);
  }
  var keys = Array.from(journalScope).sort();
  var signature = JSON.stringify(keys);
  if (litScopeCacheRows && signature === litScopeCacheKey) return litScopeCacheRows;
  var seen = new Set(), rows = [];
  keys.forEach(function (key) {
    (litJournalPapers.get(key) || []).forEach(function (p) {
      if (!seen.has(p)) { seen.add(p); rows.push(p); }
    });
  });
  litScopeCacheKey = signature; litScopeCacheRows = rows;
  return rows;
}

function litBeginPaperLoad(key, searchOnly) {
  var load = { controller: new AbortController(), searchOnly: !!searchOnly };
  litPaperLoads[key] = load;
  return load;
}
function litRetainPaperLoad(key, searchOnly) {
  // A preference picker or another explicit consumer may need this file even
  // when it is outside the current search, so do not cancel its download.
  if (!searchOnly && litPaperLoads[key]) litPaperLoads[key].searchOnly = false;
}
function litFinishPaperLoad(key, load) {
  if (litPaperLoads[key] === load) delete litPaperLoads[key];
}
function litCancelUnusedPaperLoads(required) {
  Object.keys(litPaperLoads).forEach(function (key) {
    var load = litPaperLoads[key];
    if (load.searchOnly && !required.has(key)) load.controller.abort();
  });
}
// Compile each query once, and normalize only the fields it actually searches.
// Cache source text alongside its normalized value so later metadata edits are safe.
var litSearchOrder = null;
function litSearchText(p, field) {
  var cache = p._litSearch;
  if (!cache) cache = p._litSearch = {};
  var source = p[field] || '';
  if (!cache[field] || cache[field].source !== source) {
    cache[field] = { source: source, lower: source.toLowerCase() };
  }
  return cache[field];
}
function litCompileTerm(query, author) {
  if (!query) return function () { return true; };
  var quoted = query.match(/^"(.*)"$/);
  if (quoted) {
    var phrase = quoted[1].trim();
    if (!phrase) return function () { return true; };
    var re = new RegExp('\\b' + escRegex(phrase) + '\\b');
    return function (text) { return re.test(text.lower); };
  }
  // A leading quote without a closing quote retains textMatch's substring rule.
  if (!author || query.charAt(0) === '"') {
    return function (text) { return text.lower.indexOf(query) !== -1; };
  }
  query = nameFold(query);
  return function (text) {
    if (text.folded === undefined) text.folded = nameFold(text.lower);
    var idx = 0;
    while ((idx = text.folded.indexOf(query, idx)) !== -1) {
      if (!idx || !/[a-zà-ɏ]/i.test(text.folded.charAt(idx - 1))) return true;
      idx++;
    }
    return false;
  };
}
function litCompileSearch() {
  var fields = [ ['Title', 'title', 'filterSearch'], ['Authors', 'author', 'filterAuthors'],
    ['Affiliations', 'affiliation', 'filterAffiliations'], ['Abstract', 'abstract', 'filterAbstracts'] ];
  var tests = [];
  fields.forEach(function (f) {
    var terms = Array.from(sel[f[1]]);
    var live = document.getElementById(f[2]).value.trim().toLowerCase();
    if (live) terms.push(live);
    if (!terms.length) return;
    var matchers = terms.map(function (q) { return litCompileTerm(q, f[1] === 'author'); });
    var rawMatchers = f[1] === 'abstract' ? terms.map(function (q) {
      var quoted = q.match(/^"(.*)"$/);
      var needle = quoted ? quoted[1].trim() : q;
      // Removing a trailer can create a word boundary at the new end.
      // Raw text is only a substring pre-check, even for quoted queries.
      return function (text) { return text.lower.indexOf(needle) !== -1; };
    }) : matchers;
    tests.push(function (p) {
      var cachedAbstract = f[1] === 'abstract' && p._absq !== undefined;
      var text = cachedAbstract
        ? { lower: p._absq } : litSearchText(p, f[0]);
      // Cleaning only removes text. Reject raw-text misses before running the
      // cleaner, then verify against the exact abstract shown on the card.
      var initialMatchers = cachedAbstract ? matchers : rawMatchers;
      for (var i = 0; i < initialMatchers.length; i++) if (!initialMatchers[i](text)) return false;
      if (f[1] === 'abstract' && p._absq === undefined) {
        var shown = { lower: absSearchText(p) };
        p._litSearch.Abstract = undefined; // keep only the cleaned search text
        for (var j = 0; j < matchers.length; j++) if (!matchers[j](shown)) return false;
      }
      return true;
    });
  });
  var identities = Object.keys(sel.authorIdentity).map(function (label) {
    return new Set(sel.authorIdentity[label].map(function (v) { return nameFold(v).trim(); }));
  });
  return function (p) {
    if (preprintOnly && !safeUrl(p.Preprint)) return false;
    if (citedByFilter && !citedByFilter.dois.has(p._bdoi || (p._bdoi = refsNormDoi(p.DOI)))) return false;
    for (var i = 0; i < tests.length; i++) if (!tests[i](p)) return false;
    if (identities.length) {
      var text = litSearchText(p, 'Authors');
      if (!text.names) text.names = nameFold(text.lower).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      for (var j = 0; j < identities.length; j++) {
        if (!text.names.some(function (n) { return identities[j].has(n); })) return false;
      }
    }
    return true;
  };
}

// Results and all five cascading facets share one pass. A facet ignores only
// its own selection: a row failing two dimensions cannot contribute anywhere.
function litEditorialApplies(p, field, scope) {
  var keys = field === 'editor' || field === 'area' ? ['ms'] : field === 'se' ? ['isre', 'mksc'] : ['isre'];
  // An explicit multi-journal scope keeps unrelated journals eligible. With
  // no relevant journal in scope, retain a standalone editorial search's
  // restrictive meaning (including older saved alerts with no journal chips).
  if (!scope || !keys.some(function(k) { return scope.has(k); })) return true;
  return keys.indexOf(p.JKey) !== -1 || (p._jkeys || []).some(function(k) { return keys.indexOf(k) !== -1; });
}

function litCollectSearch(includeOtherJournals, recentRows) {
  var drop = document.querySelector('#csJournal .custom-select-dropdown');
  var journals = !journalScope || includeOtherJournals || (drop && drop.classList.contains('open'));
  // Recent rows are a separate, date-windowed dataset, not indexed allPapers.
  var scan = !recentRows && litTitleScan;
  var basis = scan ? scan.parts.flatMap(part => part.rows) :
    recentRows || (journals ? allPapers : litPapersInScope());
  var sort = document.getElementById('sortBy').value;
  var ordered = litSearchOrder && litSearchOrder.basis === basis && litSearchOrder.sort === sort;
  var rows = ordered ? litSearchOrder.rows : basis;
  var common = litCompileSearch();
  var out = { basis: basis, sort: sort, ordered: !!ordered, rows: [], scope: 0, journal: journals ? Object.create(null) : null,
    editor: Object.create(null), area: Object.create(null), se: Object.create(null),
    ae: Object.create(null), year: Object.create(null) };
  function count(counts, value) { if (value) counts[value] = (counts[value] || 0) + 1; }
  function countNames(counts, values) { (values || []).forEach(function (v) { count(counts, v); }); }
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i], inScope = (!scan && !recentRows && !journals) || matchesJournal(p);
    if (inScope) out.scope++;
    var failed = 0;
    if (sel.editor.size && litEditorialApplies(p, 'editor', journalScope) && !(p._editors || []).some(function (v) { return sel.editor.has(v); })) failed |= 1;
    if (sel.area.size && litEditorialApplies(p, 'area', journalScope) && !sel.area.has(p._area)) failed |= 2;
    if (sel.se.size && litEditorialApplies(p, 'se', journalScope) && !(p._se || []).some(function (v) { return sel.se.has(v); })) failed |= 4;
    if (sel.ae.size && litEditorialApplies(p, 'ae', journalScope) && !(p._ae || []).some(function (v) { return sel.ae.has(v); })) failed |= 8;
    if (sel.year.size && !sel.year.has(p.Year)) failed |= 16;
    if ((!inScope && (!journals || failed)) || (failed && (failed & (failed - 1)))) continue;
    if (!common(p)) continue;
    if (!failed && journals) countNames(out.journal, p._jkeys);
    if (!inScope) continue;
    if (!failed) out.rows.push(p);
    if (!(failed & ~1)) countNames(out.editor, p._editors);
    if (!(failed & ~2)) count(out.area, p._area);
    if (!(failed & ~4)) countNames(out.se, p._se);
    if (!(failed & ~8)) countNames(out.ae, p._ae);
    if (!(failed & ~16)) count(out.year, p.Year);
  }
  if (scan) {
    for (var part of scan.parts) {
      for (var [group, count] of part.discarded) {
        if (!journalScope || group.split('|').some(key => journalScope.has(key))) out.scope += count;
      }
    }
  }
  return out;
}

// Browsing an entire scope already sorts every row. Reuse that ordering for
// subsequent searches within it; filtering a sorted array preserves its order.
// Retain only one ordering, and invalidate when rows arrive or the sort changes.
function litRememberSearchOrder(result) {
  if (result.rows.length === result.basis.length) {
    litSearchOrder = { basis: result.basis, sort: result.sort, rows: result.rows };
  } else if (litSearchOrder && (litSearchOrder.basis !== result.basis || litSearchOrder.sort !== result.sort)) {
    litSearchOrder = null;
  }
}

// The alert mailer uses this same journal-specific editorial rule.
if (typeof module !== 'undefined' && module.exports) module.exports = { litEditorialApplies: litEditorialApplies };
// Unscoped title searches scan the archive without populating the journal cache.
var litTitleScan = null;
function litStopTitleScan() {
  if (litTitleScan) litTitleScan.controller.abort();
  litTitleScan = null;
}

function litPrepareTitleScan(nativeKeys, extraKeys) {
  var terms = Array.from(sel.title);
  var live = document.getElementById('filterSearch').value.trim().toLowerCase();
  if (live) terms.push(live);
  if ((journalScope && !litTitleScan) || !terms.length || recentMode) {
    litStopTitleScan();
    return false;
  }
  litCancelUnusedPaperLoads(new Set());
  var files = [];
  function add(src, base) {
    (src.files || [src.file]).forEach(function (file) { files.push(base + file); });
  }
  sourcesManifest.forEach(function (src) {
    if (nativeKeys.includes(src.key) && nativeState[src.key] !== 'done') add(src, DATA_BASE);
  });
  extraKeys.forEach(function (key) {
    if (extraState[key] !== 'done') add(EXTRA_SRC[key], EXTRA_SRC[key].base || FT50_DATA_BASE);
  });
  var previous = litTitleScan;
  var reuse = previous && previous.terms.every(term => terms.includes(term));
  var signature = JSON.stringify(files);
  if (reuse && previous.signature === signature && previous.loadedRef === allPapers) return true;
  litStopTitleScan();
  var anchor = reuse ? previous.terms : terms;
  var matchers = anchor.map(term => litCompileTerm(term, false));
  function emptyPart() { return { rows: [], discarded: new Map() }; }
  function collect(part, paper, loaded) {
    var title = { lower: (paper.Title || '').toLowerCase() };
    if (matchers.every(match => match(title))) {
      if (!loaded) { normalizeEditors(paper); computeJkeys(paper); applySubmittedPreprint(paper); }
      part.rows.push(paper);
    } else {
      if (!loaded && paper.JKey === 'pnas') computeJkeys(paper);
      var group = paper._jkeys ? paper._jkeys.join('|') : paper.JKey || '';
      part.discarded.set(group, (part.discarded.get(group) || 0) + 1);
    }
  }
  var cached = reuse ? previous.cached : new Map();
  var loaded = reuse && previous.loadedRef === allPapers ? previous.loaded : emptyPart();
  if (!reuse || loaded !== previous.loaded) allPapers.forEach(p => collect(loaded, p, true));
  var missing = files.filter(url => !cached.has(url));
  var scan = litTitleScan = { signature, terms: anchor, controller: new AbortController(),
    cached, loaded, loadedRef: allPapers, parts: [loaded].concat(files.filter(url => cached.has(url)).map(url => cached.get(url))),
    pending: missing.length, failed: false };
  (async function () {
    for (var url of missing) {
      try {
        var response = await fetch(url, { signal: scan.controller.signal });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        var part = emptyPart();
        await litReadPaperArray(response, paper => collect(part, paper, false));
        if (litTitleScan !== scan) return;
        cached.set(url, part);
        scan.parts.push(part);
      } catch (error) {
        if (scan.controller.signal.aborted) return;
        scan.failed = true;
      }
      if (litTitleScan !== scan) return;
      scan.pending--;
      afterSourceArrived();
      if (litTitleScan !== scan) return;
    }
  })();
  return true;
}

// The published files are JSON arrays of objects. Split only at an object's
// closing brace, respecting nested objects, quoted braces and escaped quotes.
async function litReadPaperArray(response, visit) {
  var reader = response.body.getReader(), decoder = new TextDecoder();
  var depth = 0, quoted = false, escaped = false, carry = '', ended = false;
  try {
    while (true) {
      var chunk = await reader.read();
      var text = decoder.decode(chunk.value, { stream: !chunk.done });
      var start = depth ? 0 : -1;
      for (var i = 0; i < text.length; i++) {
        var c = text[i];
        if (quoted) {
          if (escaped) escaped = false;
          else if (c === '\\') escaped = true;
          else if (c === '"') quoted = false;
        } else if (c === '"') quoted = true;
        else if (c === '{') { if (!depth++) start = i; }
        else if (c === '}' && --depth === 0) {
          visit(JSON.parse(carry + text.slice(start, i + 1)));
          carry = ''; start = -1;
        } else if (!depth && c === ']') ended = true;
      }
      if (start >= 0) carry += text.slice(start);
      if (chunk.done) break;
    }
    if (depth || !ended) throw new Error('Incomplete paper array');
  } finally { reader.releaseLock(); }
}
