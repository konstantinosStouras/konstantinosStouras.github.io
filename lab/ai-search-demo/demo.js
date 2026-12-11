
(function () {
'use strict';
const Specs=window.SVSpecs, CT=window.SVContent, P=Specs.withDefaults(null);
let B=window.SVBackend.create({params:P});
let S, PLAN, review, chart=null, busy=false, sel=51;
const LATENCY_MS=320;
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function show(id) {
    updateReader(id);
    var scr = document.querySelectorAll('.screen');
    for (var i = 0; i < scr.length; i++) scr[i].classList.toggle('active', scr[i].id === id);
    window.scrollTo(0, 0);
  }
  function prose(text) {
    return String(text || '').split(/\n\s*\n/).map(function (para) {
      return '<p>' + esc(para).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }
  function tokens(text) {
    if (!P) return text;
    return String(text || '')
      .replace(/\{J\}/g, P.env.positions)
      .replace(/\{L\}/g, P.env.stepBound)
      .replace(/\{stepBound\}/g, P.env.stepBound)
      .replace(/\{revealCost\}/g, P.costs.revealCost)
      .replace(/\{queryCost\}/g, P.costs.queryCost)
      .replace(/\{revealCap\}/g, P.costs.revealCap)
      .replace(/\{queryCap\}/g, P.costs.queryCap)
      .replace(/\{scored\}/g, P.rounds.scoredPerBlock)
      .replace(/\{warmup\}/g, P.rounds.warmupPerBlock)
      .replace(/\{scoreRule\}/g, bestFoundRule()
        ? 'Your score is the highest open prize minus everything you spent that round.'
        : 'Your score for the round is the true prize at the position you nominate, minus everything you spent that round.')
      .replace(/\{scoreRuleNote\}/g, bestFoundRule()
        ? 'Prizes open at the start are free and count just like prizes you reveal. ' +
          'If no prize is open, your best prize is 0. Stopping opens nothing new.'
        : 'You may nominate any position \u2014 one you revealed, or one you never touched. The true prize there is ' +
          'what counts, whatever you believed about it.')
      .replace(/\{stopVerb\}/g, bestFoundRule() ? 'stop' : 'stop and nominate one position')
      .replace(/\{prizeMin\}/g, P.env.prizeMin)
      .replace(/\{prizeMax\}/g, P.env.prizeMax)
      .replace(/\{K\}/g, currentK());
  }
  function bestFoundRule() { return !(P && P.costs && P.costs.stopRule === 'nominate'); }
  function bestKnown() {
    var known = preOpenedPairs().concat(revealedPairs()), best = null;
    known.forEach(function (x) { if (best == null || x.val > best.val) best = x; });
    return best;
  }
  function currentK() {
    var r = currentRound();
    return (r && r.ai_k) ? r.ai_k : P.ai.sparseK;
  }
  function route() {
    switch (S.phase) {
      case 'consent': return showConsent();
      case 'registration': return showRegistration();
      case 'instructions': return showInstructions();
      case 'quiz': return showQuiz();
      case 'aiinstructions': return showAiInstructions();
      case 'aiquiz': return showAiQuiz();
      case 'blockintro': return showBlockIntro();
      case 'round': return startRound();
      case 'survey': return showSurvey();
      case 'debrief': return showDebrief();
      case 'done': return showDone();
      default: return showConsent();
    }
  }
function goto(phase){ S.phase=phase; route(); }
  function showInstructions() {
    var pages = CT.INSTRUCTIONS;
    var i = Math.max(0, Math.min(pages.length - 1, S.instrIdx || 0));
    S.instrIdx = i;
    $('instr-step').textContent = 'Instructions ' + (i + 1) + ' of ' + pages.length;
    $('instr-title').textContent = pages[i].title;
    $('instr-body').innerHTML = prose(tokens(pages[i].body));
    $('btn-instr-back').style.visibility = i === 0 ? 'hidden' : 'visible';
    $('btn-instr-next').textContent = (i === pages.length - 1) ? 'Continue to a quick check' : 'Next';
    $('btn-instr-back').onclick = function () { S.instrIdx = i - 1;  showInstructions(); };
    $('btn-instr-next').onclick = function () {
      if (i === pages.length - 1) { goto('quiz'); return; }
      S.instrIdx = i + 1;  showInstructions();
    };
    show('s-instructions');
  }
  function quizReminder(withAi) {
    var li = [];
    li.push('Neighbouring positions differ by at most <b>' + P.env.stepBound + '</b> points.');
    li.push('<b>Revealing</b> a position costs <b>' + P.costs.revealCost + ' points</b> and shows its true prize.');
    if (withAi) {
      li.push('<b>Asking the AI</b> about a position costs <b>' + P.costs.queryCost + ' points</b> and returns its estimate. ' +
        'That number is <b>not a prize</b> — it can be wrong.');
      li.push('The AI knows a few positions <b>exactly</b> and interpolates between them. Beyond the outermost ' +
        'position it knows, it repeats that value. You are never told which positions it knows.');
      li.push('Every answer looks and arrives the same way, whether it was known or guessed.');
    }
    li.push(bestFoundRule()
      ? '<b>Stopping</b> is free and opens nothing new. Your score is the <b>highest open prize (including any open at the start), minus ' +
        'everything you spent</b> that round — which can be negative.'
      : '<b>Stopping</b> is free. Your score is the <b>true prize where you stop, minus everything you spent</b> ' +
        'that round — which can be negative.');
    li.push('Prizes are drawn <b>afresh every round</b>.');
    return '<h4>What you need to answer these</h4><ul><li>' + li.join('</li><li>') + '</li></ul>';
  }
  function renderQuiz(qs, hostId, feedbackId, btnId, onDone) {
    var host = $(hostId);
    var reviewing = false;
    var rem = $(hostId === 'aiquiz-body' ? 'aiquiz-reminder' : 'quiz-reminder');
    if (rem) rem.innerHTML = quizReminder(hostId === 'aiquiz-body');
    host.innerHTML = qs.map(function (q, qi) {
      return '<div class="quiz-q" data-q="' + esc(q.id) + '">' +
        '<div class="q-prompt">' + (qi + 1) + '. ' + esc(tokens(q.prompt)) + '</div>' +
        q.options.map(function (o, oi) {
          return '<label class="quiz-opt"><input type="radio" name="' + esc(q.id) + '" value="' + oi + '"><span>' + esc(tokens(o)) + '</span></label>';
        }).join('') +
        '<div class="q-fb" style="display:none;"></div>' +
        '</div>';
    }).join('');
    $(feedbackId).style.display = 'none';
    $(feedbackId).className = 'feedback bad';
    $(btnId).textContent = 'Submit answers';
    $(btnId).onclick = function () {
      if (reviewing) { onDone(); return; }
      var allStrictOk = true, anyWrong = false, unanswered = 0;
      qs.forEach(function (q) {
        if (!host.querySelector('input[name="' + q.id + '"]:checked')) unanswered++;
      });
      if (unanswered) {
        $(feedbackId).textContent = 'Please answer ' + (unanswered === qs.length ? 'the questions' :
          (unanswered === 1 ? 'the remaining question' : 'the ' + unanswered + ' remaining questions')) + ' before continuing.';
        $(feedbackId).style.display = 'block';
        var firstBlank = qs.filter(function (q) { return !host.querySelector('input[name="' + q.id + '"]:checked'); })[0];
        var el = firstBlank && host.querySelector('.quiz-q[data-q="' + firstBlank.id + '"]');
        if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      qs.forEach(function (q) {
        var picked = host.querySelector('input[name="' + q.id + '"]:checked');
        if (!picked) { anyWrong = true; if (q.strict) allStrictOk = false; return; }
        var ok = (+picked.value === q.answer);
        if (!ok) { anyWrong = true; if (q.strict) allStrictOk = false; }
        var fb = host.querySelector('.quiz-q[data-q="' + q.id + '"] .q-fb');
        if (fb) {
          fb.style.display = 'block';
          fb.className = 'q-fb feedback ' + (ok ? 'good' : 'bad');
          fb.innerHTML = ok
            ? '<b>✓ Correct.</b> ' + esc(tokens(q.why || ''))
            : esc(q.strict
              ? 'Not quite — this one has to be right before you can continue. Re-read the reminder above.'
              : 'Not quite. The correct answer is: ' + tokens(q.options[q.answer]));
        }
      });
      var strictMode = (P.ops.gateQ2 === 'strict');
      if (strictMode && !allStrictOk) {
        $(feedbackId).textContent = 'One answer still needs correcting before you can continue.';
        $(feedbackId).style.display = 'block';
        return;
      }
      if (anyWrong && P.ops.gateOther === 'block') {
        $(feedbackId).textContent = 'Please correct the highlighted answers.';
        $(feedbackId).style.display = 'block';
        return;
      }
      reviewing = true;
      var inputs = host.querySelectorAll('input[type=radio]');
      for (var ii = 0; ii < inputs.length; ii++) inputs[ii].disabled = true;
      $(btnId).textContent = 'Continue';
      $(feedbackId).className = 'feedback good';
      $(feedbackId).textContent = anyWrong
        ? 'Have a look at the answers below \u2014 each one says why. Continue when you are ready.'
        : 'All correct. Each answer below says why \u2014 continue when you are ready.';
      $(feedbackId).style.display = 'block';
    };
  }
  function showQuiz() {
    renderQuiz(CT.QUIZ_BASE, 'quiz-body', 'quiz-feedback', 'btn-quiz', function () { goto('blockintro'); });
    show('s-quiz');
  }
  function showAiInstructions() {
    var pages = CT.AI_INSTRUCTIONS;
    var i = Math.max(0, Math.min(pages.length - 1, S.aiInstrIdx || 0));
    S.aiInstrIdx = i;
    $('ai-step').textContent = 'About the AI · ' + (i + 1) + ' of ' + pages.length;
    $('ai-title').textContent = pages[i].title;
    $('ai-body').innerHTML = prose(tokens(pages[i].body));
    $('btn-ai-back').style.visibility = i === 0 ? 'hidden' : 'visible';
    $('btn-ai-next').textContent = (i === pages.length - 1) ? 'Continue to a quick check' : 'Next';
    $('btn-ai-back').onclick = function () { S.aiInstrIdx = i - 1;  showAiInstructions(); };
    $('btn-ai-next').onclick = function () {
      if (i === pages.length - 1) { goto('aiquiz'); return; }
      S.aiInstrIdx = i + 1;  showAiInstructions();
    };
    show('s-aiinstructions');
  }
  function showAiQuiz() {
    renderQuiz(CT.QUIZ_AI, 'aiquiz-body', 'aiquiz-feedback', 'btn-aiquiz', function () {
      if(mode==='instructions' && S.roundPtr===0){ goto('blockintro'); return; }
      S.aiGateDone = true;
      goto('blockintro');
    });
    show('s-aiquiz');
  }
  function currentRound() { return (PLAN && PLAN.rounds[S.roundPtr]) || null; }
  function showBlockIntro() {
    if(mode==='instructions') $('selectors').hidden=true;
    var r = currentRound();
    if (!r) { goto(P.ops.exitSurvey ? 'survey' : (P.ops.debrief ? 'debrief' : 'done')); return; }
    if (r.condition === 'AI_ON' && !S.aiGateDone) { goto('aiinstructions'); return; }
    var prev = PLAN.rounds[S.roundPtr - 1];
    var title, body;
    var warm = P.rounds.warmupPerBlock;
    if (!prev) {
      if (warm > 0) {
        title = 'Part 1 — Search without AI';
        body = 'The next ' + warm + ' rounds are **practice**. They do not count towards anything — they are there so the screen is familiar before the scored rounds start.' +
          ' You will search on your own throughout Part 1.';
      } else {
        title = 'The first part';
        body = 'The next **' + P.rounds.scoredPerBlock + ' rounds count**.' +
          (r.condition === 'AI_ON' ? ' The AI is available throughout.' : ' There is no AI in this part.');
      }
    } else if (prev.block !== r.block) {
      title = 'Part 2 — Search with AI';
      body = '**From here on you can also ask the AI.** The other rules stay the same.' +
        '\n\n' + (warm > 0
          ? 'The next ' + warm + ' rounds are practice again, then ' + P.rounds.scoredPerBlock + ' scored rounds.'
          : 'The next ' + P.rounds.scoredPerBlock + ' rounds count, just like the first part.');
    } else if (prev.scored === false && r.scored === true) {
      title = 'Practice over — the scored rounds start now';
      body = 'The next ' + P.rounds.scoredPerBlock + ' rounds count.' +
        (r.condition === 'AI_ON' ? ' The AI is available throughout.' : ' There is no AI in this part.');
    } else {
      goto('round'); return;
    }
    $('bi-title').textContent = title;
    $('bi-body').innerHTML = prose(tokens(body));
    $('btn-bi').onclick = function () { goto('round'); };
    show('s-blockintro');
  }
  function startRound() {
    var r = currentRound();
    const keepPrivate = mode==='task' && S.keepPrivate && choose('treatment')!=='OFF';
    if (!r) { goto(P.ops.exitSurvey ? 'survey' : (P.ops.debrief ? 'debrief' : 'done')); return; }
    show('s-loading');
    const settings = mode === 'task' ? {treatment: choose('treatment'), shape: choose('shape')} : null;
    B.startRound(S.code, S.sequence, r.round_index, settings).then(function (d) {
      r.spec_id = d.spec_id;
      r.condition = d.condition || r.condition;
      r.scored = (d.scored != null) ? d.scored : r.scored;
      r.seed_shape = d.seed_shape;
      r.ai_density = d.ai_density;
      r.ai_k = d.ai_k;
      S.round = {
        open: true,
        startedAt: Date.now(),
        preOpened: d.pre_opened || [],
        queries: [], reveals: [],
        decisionIdx: 0,
        lastActionAt: Date.now(),
        capHit: null
      };
      sel = Math.round((P.env.positions + 1) / 2);
      buildRoundUI();
      renderRound();
      show('s-round');
      if (keepPrivate) { $('show-private').checked=true; togglePrivatePoints(); }
      armNudges();
      if(mode!=='task') maybeMilestone();
    }, serverProblem);
  }
function serverProblem(){ clearNudges(); $('s-loading').textContent='The round could not be displayed. Return to the welcome page and try again.'; show('s-loading'); }
  function preOpenedPairs() { return (S.round && S.round.preOpened) || []; }
  function revealedPairs() { return S.round.reveals.map(function (x) { return { pos: x.pos, val: x.val }; }); }
  function knownPairs() { return preOpenedPairs().concat(revealedPairs()).sort(function (a, b) { return a.pos - b.pos; }); }
  // A treatment switch replaces the displayed estimates, never the paid history.
  function modelQueries() {
    return S.round.displayAnswers || S.round.queries;
  }
  function askedPairs() {
    var byPos = {};
    modelQueries().forEach(function (q) { byPos[q.pos] = q.val; });
    return Object.keys(byPos).map(function (p) { return { pos: +p, val: byPos[p] }; })
      .sort(function (a, b) { return a.pos - b.pos; });
  }
  function isRevealed(p) {
    var pre = preOpenedPairs();
    for (var j = 0; j < pre.length; j++) if (pre[j].pos === p) return true;
    for (var i = 0; i < S.round.reveals.length; i++) if (S.round.reveals[i].pos === p) return true;
    return false;
  }
  function wasQueried(p) {
    return modelQueries().some(q => q.pos === p);
  }
  function bestTrueKnown() {
    var k = knownPairs(), b = null;
    for (var i = 0; i < k.length; i++) if (b === null || k[i].val > b) b = k[i].val;
    return b;
  }
  function bestEstimate() {
    var b = bestTrueKnown();
    askedPairs().forEach(function (q) { if (b === null || q.val > b) b = q.val; });
    return b;
  }
  function spend() {
    return S.round.queries.length * P.costs.queryCost + S.round.reveals.length * P.costs.revealCost;
  }
  function renderRoundCounter() {
    if(mode==='task')return;
    var el = $('side-round-n'), left = $('side-round-left');
    if (!el || !PLAN) return;
    var total = PLAN.rounds.length, n = Math.min(S.roundPtr + 1, total);
    el.textContent = 'Round ' + n + ' / ' + total;
    if (left) {
      var togo = total - n;
      left.textContent = togo === 0 ? 'last round of the study'
        : plural(togo, 'round') + ' to go after this one';
    }
  }
  function renderReminder(aiOn) {
    var el = $('round-reminder');
    if (!el) return;
    var out = ['Prizes run from <b>' + P.env.prizeMin + '</b> to <b>' + P.env.prizeMax +
      ' points</b>, and neighbouring positions differ by at most <b>&plusmn;' +
      P.env.stepBound + ' points</b>.'];
    if (aiOn) {
      out.push('<b>Revealing</b> a position costs <b>' + P.costs.revealCost +
        ' points</b> and shows its true prize, while <b>asking the AI</b> costs <b>' +
        P.costs.queryCost + ' points</b> and returns an estimate that can be wrong.');
      out.push('It interpolates from the prizes it knows, and every position you reveal is added to them.');
    } else {
      out.push('<b>Revealing</b> a position costs <b>' + P.costs.revealCost +
        ' points</b> and shows its true prize.');
    }
    if (preOpenedPairs().length) out.push('Prizes open at the start count towards your score and cost nothing.');
    out.push('<b>Stopping</b> is free: you score the ' + (bestFoundRule()
      ? '<b>highest open prize</b>' : '<b>true prize where you stop</b>') +
      ', minus everything you spent.');
    el.innerHTML = '<b>Remember</b>: ' + out.join(' ');
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function assignButtonOrder(fromServer) {
    if (fromServer === 'ask_first' || fromServer === 'reveal_first') return fromServer;
    if (S.buttonOrder === 'ask_first' || S.buttonOrder === 'reveal_first') return S.buttonOrder;
    return Specs.buttonOrder(P, S.code);      // client-mode fallback
  }
  var askPanel = null;
  function applyActionOrder() {
    var pair = $('act-pair'), ask = $('ask-panel') || askPanel, rev = $('reveal-panel');
    if (!pair || !rev) return;
    var r = currentRound();
    var aiOn = !!(r && r.condition === 'AI_ON');
    if (ask) askPanel = ask;
    pair.className = 'act-pair' + (aiOn ? '' : ' solo');
    if (!aiOn) {
      if (askPanel && askPanel.parentNode) askPanel.parentNode.removeChild(askPanel);
      return;
    }
    if (askPanel && !askPanel.parentNode) pair.appendChild(askPanel);
    if (!askPanel) return;
    var wantRevealFirst = (S.buttonOrder === 'reveal_first');
    var isRevealFirst = !!(rev.compareDocumentPosition(askPanel) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (wantRevealFirst !== isRevealFirst) {
      if (wantRevealFirst) pair.insertBefore(rev, askPanel); else pair.insertBefore(askPanel, rev);
    }
  }
  function buildRoundUI() {
    var r = currentRound();
    var aiOn = (r.condition === 'AI_ON');
    var nParts = 0;
    for (var bi = 0; bi < PLAN.rounds.length; bi++) {
      if (PLAN.rounds[bi].block > nParts) nParts = PLAN.rounds[bi].block;
    }
    $('round-label').textContent =
      (r.scored ? 'Round ' + scoredOrdinal(r) : 'Practice round (not scored)') +
      ' · Part ' + r.block + ' (out of ' + nParts + ')';
    $('round-sub').textContent = aiOn
      ? 'The AI\u2019s interpolative prediction technology is updated by the locations and ' +
        'values of any new prizes you find, and it will answer about any position you ask.'
      : (mode==='task' ? 'Searching without AI.' : 'No AI in this part.');
    $('round-sub').className = 'round-sub' + (aiOn ? ' ai' : '');
    renderRoundCounter();
    renderReminder(aiOn);
    applyActionOrder();
    if (aiOn && $('ask-cost')) $('ask-cost').textContent = '\u2212' + P.costs.queryCost + ' points';
    $('reveal-cost').textContent = '\u2212' + P.costs.revealCost + ' points';
    if (!chart) {
      chart = window.SVChart.create($('plot'), {
        positions: P.env.positions,
        onSelect: function (p, via) { setSel(p, via || 'click'); }
      });
    }
    var slider = $('pos-slider');
    slider.min = 1; slider.max = P.env.positions; slider.value = sel;
    slider.oninput = function () { setSel(+slider.value, 'drag'); };
    $('btn-pos-left').onclick = function () { setSel(sel - 1, 'arrow'); };
    $('btn-pos-right').onclick = function () { setSel(sel + 1, 'arrow'); };
    var num = $('pos-input');
    num.min = 1; num.max = P.env.positions; num.value = sel;
    num.oninput = function () {
      var v = parseInt(num.value, 10);
      if (isFinite(v)) setSel(v, 'click');
    };
    if ($('btn-ask')) $('btn-ask').onclick = doAsk;
    $('btn-reveal').onclick = doReveal;
    $('btn-nominate').onclick = openNominate;
    if ($('btn-instr-open')) $('btn-instr-open').onclick = openSummary;
  }
  function scoredOrdinal(r) {
    var n = 0;
    for (var i = 0; i <= S.roundPtr && i < PLAN.rounds.length; i++) if (PLAN.rounds[i].scored && PLAN.rounds[i].block === r.block) n++;
    return n + ' of ' + P.rounds.scoredPerBlock;
  }
  function setSel(p, via) {
    p = Math.max(1, Math.min(P.env.positions, Math.round(p || 1)));
    if (p === sel) return;
    sel = p;
    $('pos-slider').value = p;
    $('pos-input').value = p;
    renderRound();
  }
  function togglePrivatePoints() {
    const enabled=mode==='task' && S.phase==='round' && currentRound().condition==='AI_ON' && $('show-private').checked;
    const values=$('private-values');
    values.replaceChildren();
    values.hidden=!enabled;
    privatePoints=enabled ? B.peek().privateAnchors.slice().sort((a,b)=>a.pos-b.pos) : [];
    if(enabled){
      const label=document.createElement('strong');
      label.textContent='Position → prize';
      values.append(label);
      privatePoints.forEach(({pos,val})=>{
        const item=document.createElement('span');
        item.textContent=pos+' → '+val;
        values.append(item);
      });
    }
    renderRound();
  }
  let privatePoints=[];
  function renderLegend(aiOn, truth, curve) {
    var el = $('legend');
    if (!el) return;
    var html = '';
    if (preOpenedPairs().length) {
      html += '<span class="lg"><i class="sw pre"></i> open at the start (free, counts towards score)</span>';
    }
    if (revealedPairs().length) {
      html += '<span class="lg"><i class="sw rev"></i> you revealed (true prize)</span>';
    }
    if (aiOn && askedPairs().length) {
      html += '<span class="lg"><i class="sw ask"></i> the AI’s answer (may be wrong)</span>';
    }
    if (truth) html += '<span class="lg"><i class="sw truth"></i> true prizes</span>';
    if (curve) html += '<span class="lg"><i class="sw aicurve"></i> current ' +
      (currentRound().ai_density === 'DENSE' ? 'dense' : 'sparse') + ' AI prediction</span>';
    if(aiOn && privatePoints.length){
      html += '<span class="lg"><i class="sw private"></i> known privately by the AI at the start</span>';
    }
    el.innerHTML = html;
    el.style.display = html ? '' : 'none';
  }
  function renderRound() {
    var r = currentRound(), aiOn = (r.condition === 'AI_ON');
    const truth = mode === 'task' && $('show-truth').checked;
    const curve = mode === 'task' && aiOn && $('show-curve').checked;
    const overlay = truth || curve ? B.peek() : null;
    renderLegend(aiOn, truth, curve);
    chart.render({
      selected: sel,
      preOpened: preOpenedPairs(),
      revealed: revealedPairs(),
      asked: aiOn ? askedPairs() : [],
      privatePoints: aiOn ? privatePoints : [],
      showTruth: truth, truth: truth ? overlay.truth : null,
      showAiCurve: curve, aiCurve: curve ? overlay.curve : null,
    });
    var qCost = S.round.queries.length * P.costs.queryCost;
    var rCost = S.round.reveals.length * P.costs.revealCost;
    var knownPairs = preOpenedPairs().concat(revealedPairs());
    var best = bestKnown();
    $('sb-best').innerHTML = best
      ? best.val + '<span class="sub">at position ' + best.pos + '</span>'
      : '0';
    $('sb-reveal').textContent = rCost;
    $('sb-reveal-n').textContent = plural(S.round.reveals.length, 'position') + ' revealed';
    $('sb-ai').textContent = qCost;
    $('sb-ai-n').textContent = plural(S.round.queries.length, 'question') + ' asked';
    $('sb-ai-wrap').style.display = aiOn || qCost ? '' : 'none';
    var sbNet = $('sb-net');
    if (bestFoundRule()) {
      var revenue = best ? best.val : 0;
      var netB = revenue - qCost - rCost;
      sbNet.innerHTML = netB + '<span class="sub">' + revenue + ' − ' + (qCost + rCost) + ' spent</span>';
      sbNet.parentNode.classList.toggle('neg', netB < 0);
    } else {
      var selVal = null;
      knownPairs.forEach(function (x) { if (x.pos === sel) selVal = x.val; });
      if (selVal != null) {
        var netN = selVal - (qCost + rCost);
        sbNet.innerHTML = netN + '<span class="sub">' + selVal + ' at position ' + sel + ' − ' + (qCost + rCost) + ' spent</span>';
        sbNet.parentNode.classList.toggle('neg', netN < 0);
      } else {
        sbNet.innerHTML = '—<span class="sub">true prize at position ' + sel + ' unknown</span>';
        sbNet.parentNode.classList.remove('neg');
      }
    }
    var revealedHere = isRevealed(sel);
    $('btn-reveal').disabled = busy || revealedHere || S.round.reveals.length >= P.costs.revealCap;
    $('btn-reveal').title = revealedHere ? 'This position is already open. Choose a hidden position to reveal.' : '';
    if ($('btn-ask')) {
      $('btn-ask').disabled = busy
        || (!P.ai.allowRequery && wasQueried(sel))
        || (S.round.queries.length >= P.costs.queryCap);
    }
    $('btn-nominate').disabled = busy;
    if (bestFoundRule()) {
      var bk = bestKnown();
      $('btn-nominate').textContent = bk
        ? 'Stop and take your best prize: ' + bk.val + ' points'
        : 'Stop with no prize found';
      $('btn-nominate').title = bk
        ? 'Ends the round and takes ' + bk.val + ' points, found at position ' + bk.pos + '.'
        : 'Ends the round. You have not found a prize yet, so there is nothing to take.';
    } else {
      $('btn-nominate').textContent = 'Stop and nominate position ' + sel;
      $('btn-nominate').title = '';
    }
    if ($('stop-note')) {
      $('stop-note').textContent = bestFoundRule()
        ? 'You keep the highest open prize, including any open at the start, minus what you spent. Stopping opens nothing new.'
        : 'Ends the round on the selected position. Your score is the true prize there, minus what you spent.';
    }
    var capMsg = '';
    if (S.round.reveals.length >= P.costs.revealCap) capMsg = 'You have reached the limit of ' + P.costs.revealCap + ' reveals in a round.';
    else if (S.round.queries.length >= P.costs.queryCap) capMsg = 'You have reached the limit of ' + P.costs.queryCap + ' questions in a round.';
    $('cap-note').textContent = capMsg;
    $('cap-note').style.display = capMsg ? '' : 'none';
  }
  function withLatency(fn) {
    if (busy) return;
    busy = true;
    $('plot').classList.add('working');
    renderRound();
    var started = Date.now(), released = false;
    function release() {
      if (released) return;
      released = true;
      busy = false;
      $('plot').classList.remove('working');
      if (S && S.round && S.round.open) renderRound();
    }
    fn(function () {
      var left = LATENCY_MS - (Date.now() - started);
      if (left > 0) setTimeout(release, left); else release();
    });
  }
  function doAsk() {
    if (busy || currentRound().condition !== 'AI_ON') return;
    if (S.round.queries.length >= P.costs.queryCap) return;
    act('query', sel);
  }
  function doReveal() {
    if (busy || isRevealed(sel)) return;
    if (S.round.reveals.length >= P.costs.revealCap) return;
    act('reveal', sel);
  }
  function act(action, pos) {
    withLatency(function (done) {
      B.act(action, pos, S.round.decisionIdx, S.code, currentRound().round_index).then(function (res) {
        var value = res.value;
        S.round.lastActionAt = Date.now();
        hideNudge();
        if (action === 'query') {
          const answer = { pos: pos, val: value };
          if (mode === 'task') answer.pair = B.pairedEstimates(pos);
          S.round.queries.push(answer);
          if (S.round.displayAnswers) S.round.displayAnswers.push(answer);
        } else S.round.reveals.push({ pos: pos, val: value });
        S.round.decisionIdx++;

        done();
        renderRound();
        if (action === 'query' && mode === 'task' && $('keep-progress').checked) {
          renderPairs();
          const pair = S.round.queries[S.round.queries.length - 1].pair;
          flashAnswer('Position ' + pos + ' · Sparse <b>' + pair.sparse +
            '</b> · Dense <b>' + pair.dense + '</b>', 'ask');
        } else {
          flashAnswer(action === 'query'
            ? 'The AI says <b>' + value + ' points</b> at position ' + pos + '.'
            : 'Position ' + pos + ' holds <b>' + value + ' points</b>.', action === 'query' ? 'ask' : 'reveal');
        }
        encourageAfterAction();
      }, function (err) { done(); serverProblem(err); });
    });
  }
  function flashAnswer(html, kind) {
    var el = $('answer-flash');
    el.innerHTML = html;
    el.className = 'answer-flash show ' + kind;
    clearTimeout(flashAnswer._t);
    flashAnswer._t = setTimeout(function () { el.className = 'answer-flash'; }, 2600);
  }
  function openNominate() {
    if (busy) return;
    var pos = sel;
    var untouched = !isRevealed(pos) && !wasQueried(pos);
    var did = S.round.queries.length + S.round.reveals.length;
    var r = currentRound();
    var rushMax = (P.ui && P.ui.rushMinActions != null) ? P.ui.rushMinActions : 2;
    S.rushWarnedBlocks = S.rushWarnedBlocks || {};
    if (encourageOn() && r && r.scored && did <= rushMax && !S.rushWarnedBlocks[r.block]) {
      S.rushWarnedBlocks[r.block] = 1;
      var R = CT.ENCOURAGE.rush;
      showEncourage('rush', R.title,
        (did ? R.bodyFew.replace('{did}', did).replace('{J}', P.env.positions) : R.bodyNone),
        R.stay, { text: R.go, onAlt: function () { openNominate(); } });
      return;
    }
    if (bestFoundRule()) {
      var bk = bestKnown();
      if (!bk) {
        $('nom-title').textContent = 'Stop with no prize found?';
        $('nom-msg').innerHTML = 'You have not revealed any position yet, so there is no prize to take. ' +
          'Stopping now scores <b>0</b>' +
          (S.round.queries.length ? ', minus what you have spent asking the AI' : '') + '.';
        $('btn-nom-ok').textContent = 'Yes, stop';
        $('ov-nominate').classList.add('show');
        $('btn-nom-cancel').onclick = function () { $('ov-nominate').classList.remove('show'); };
        $('btn-nom-ok').onclick = function () { $('ov-nominate').classList.remove('show'); doNominate(null); };
        return;
      }
      doNominate(bk.pos);
      return;
    }
    if (untouched) {
      $('nom-title').textContent = 'Stop on position ' + pos + '?';
      $('nom-msg').innerHTML = 'You have not asked about or revealed position <b>' + pos + '</b>. ' +
        'You will score whatever prize is actually there, minus what you have spent this round.';
      $('btn-nom-ok').textContent = 'Yes, stop on ' + pos;
      $('ov-nominate').classList.add('show');
      $('btn-nom-cancel').onclick = function () { $('ov-nominate').classList.remove('show'); };
      $('btn-nom-ok').onclick = function () { $('ov-nominate').classList.remove('show'); doNominate(pos); };
      return;
    }
    doNominate(pos);
  }
  function doNominate(pos) {
    if (pos == null) pos = 0;
    var capHit = (S.round.reveals.length >= P.costs.revealCap) ? 'reveal'
      : (S.round.queries.length >= P.costs.queryCap) ? 'query' : null;
    withLatency(function (done) {
      var r = currentRound();
      B.nominate(pos, null, S.code, r.round_index).then(function (res) {
      var trueVal = res.trueValue;
      var cost = res.totalCost;
      var raw = res.raw_score;
      var score = res.score;
      var takenPos = (res.nominatedPosition != null) ? res.nominatedPosition : (pos || null);
      var nomType = res.nominationType ||
        (isRevealed(pos) ? 'verified' : (wasQueried(pos) ? 'queried_only' : 'untouched'));
      var result = {
        round_index: r.round_index, spec_id: r.spec_id, block: r.block,
        condition: r.condition, scored: r.scored,
        n_queries: S.round.queries.length, n_reveals: S.round.reveals.length,
        total_cost: cost, nominated_position: takenPos, nominated_true_value: trueVal,
        nomination_type: nomType, stop_rule: (res.stopRule || (bestFoundRule() ? 'best_found' : 'nominate')),
        final_score: score, raw_score: raw,
        stopped_immediately: (S.round.decisionIdx === 0),
        cap_hit: capHit,
        interrupted: (S.interruptedRounds || []).indexOf(S.roundPtr) >= 0
      };
      if(r.scored && r.condition==='AI_ON' && (!review || result.n_queries>review.asked.length))
        review={index:r.round_index, revealed:revealedPairs(), asked:askedPairs(), nominated:takenPos?{pos:takenPos,val:trueVal}:null};
      if (r.scored) S.totalScore += score;
      S.results.push(result);
      S.lastResult = result;
      S.round.open = false;
      clearNudges();
      hideNudge();
      done();
      showInterstitial(result);
      }, function (err) { done(); serverProblem(err); });
    });
  }
  function showInterstitial(result) {
    if (!result) { nextRound(); return; }
    S.phase = 'interstitial';
    var r = PLAN.rounds[S.roundPtr];
    var askedAt = null;
    modelQueries().forEach(function (q) { if (q.pos === result.nominated_position) askedAt = q.val; });
    var plotHost = $('inter-plot');
    plotHost.innerHTML = '';
    var ic = window.SVChart.create(plotHost, { positions: P.env.positions });
    ic.render({
      selected: null,
      preOpened: preOpenedPairs(),
      revealed: revealedPairs(),
      asked: (r && r.condition === 'AI_ON') ? askedPairs() : [],
      nominated: { pos: result.nominated_position, val: result.nominated_true_value }
    });
    var host = $('inter-body');
    var lines = [];
    if (result.stop_rule === 'nominate' || (!result.stop_rule && !bestFoundRule())) {
      lines.push('<div class="res-line">You stopped on position <b>' + result.nominated_position + '</b>.</div>');
    } else if (result.nominated_position == null || result.nomination_type === 'nothing_found') {
      lines.push('<div class="res-line">You stopped without finding a prize.</div>');
    } else {
      lines.push('<div class="res-line">You took the highest open prize at position <b>' +
        result.nominated_position + '</b>.</div>');
    }
    lines.push('<div class="res-big">' + result.nominated_true_value + ' points</div>');
    if (askedAt != null) {
      var errAbs = Math.abs(askedAt - result.nominated_true_value);
      lines.push('<div class="res-line muted">The AI had said <b>' + askedAt + '</b> there — ' +
        (errAbs === 0 ? 'exactly right.' : 'out by ' + errAbs + '.') + '</div>');
    }
    var qC = result.n_queries * P.costs.queryCost, rC = result.n_reveals * P.costs.revealCost;
    var led = ['<div class="ledger">'];
    led.push('<div class="lg plus"><span>' + (result.nominated_position == null
        ? 'No prize found' : 'Prize at position ' + result.nominated_position) + '</span>' +
      '<span class="lg-v">+' + result.nominated_true_value + '</span></div>');
    led.push('<div class="lg minus"><span>Cost of revealing &mdash; ' + result.n_reveals + ' \u00d7 ' +
      P.costs.revealCost + '</span><span class="lg-v">' + (rC ? '\u2212' + rC : '0') + '</span></div>');
    if (qC || (r && r.condition === 'AI_ON')) {
      led.push('<div class="lg minus"><span>Cost of asking the AI &mdash; ' + result.n_queries + ' \u00d7 ' +
        P.costs.queryCost + '</span><span class="lg-v">' + (qC ? '\u2212' + qC : '0') + '</span></div>');
    }
    led.push('<div class="lg total"><span>Round score' + (result.scored ? '' : ' (practice, not counted)') +
      '</span><span class="lg-v">' + result.final_score + '</span></div>');
    led.push('</div>');
    lines.push(led.join(''));
    if (mode!=='task' && result.scored) {
      lines.push('<div class="res-line muted">Running total: <b>' + S.totalScore + '</b> points across ' +
        S.results.filter(function (x) { return x.scored; }).length + ' scored rounds.</div>');
    }
    var passive = passiveNudgeText(result);
    if (passive) lines.push('<div class="res-line muted" style="margin-top:10px;">' + passive + '</div>');
    var left = PLAN.rounds.length - S.roundPtr - 1;
    if (mode!=='task' && encourageOn() && left > 0) {
      var cheers = CT.ENCOURAGE.cheers;
      lines.push('<div class="res-cheer">' + esc(cheers[S.roundPtr % cheers.length]) + '</div>');
    }
    if(mode!=='task') lines.push('<div class="res-line muted">' + (left > 0 ? left + ' round' + (left === 1 ? '' : 's') + ' to go.' : 'That was the last round.') + '</div>');
    host.innerHTML = lines.join('');
    $('btn-continue').onclick = nextRound;
    show('s-interstitial');
  }
  var IDLE_FIRST_MS = 45000, IDLE_AGAIN_MS = 90000;
  var nudgeTimer = null, nudgeShownThisRound = {}, passiveRounds = 0;
  function showNudge(kind, text) {
    var el = $('tip');
    if (!el) return;
    $('tip-text').textContent = text;
    el.classList.toggle('good', kind === 'encourage');
    el.classList.add('show');
    nudgeShownThisRound[kind] = true;
  }
  function hideNudge() { var el = $('tip'); if (el) el.classList.remove('show'); }
  function armNudges() {
    clearNudges();
    nudgeShownThisRound = {};
    hideNudge();
    var x = $('tip-close');
    if (x) x.onclick = function () { hideNudge(); };
    var T = CT.ENCOURAGE.tips;
    nudgeTimer = setInterval(function () {
      if (!S || !S.round || !S.round.open || S.phase !== 'round') return;
      var since = Date.now() - (S.round.lastActionAt || S.round.startedAt || Date.now());
      var did = S.round.queries.length + S.round.reveals.length;
      if (!did && since > IDLE_FIRST_MS && !nudgeShownThisRound.start) {
        showNudge('start', T.idleStart.replace('{ask}',
          (currentRound() && currentRound().condition === 'AI_ON') ? 'ask the AI, ' : ''));
      } else if (did && since > IDLE_AGAIN_MS && !nudgeShownThisRound.mid) {
        showNudge('mid', T.idleMid);
      }
    }, 5000);
  }
  function encourageAfterAction() {
    if (!encourageOn() || nudgeShownThisRound.encourage) return;
    var r = currentRound();
    if (!r || !r.scored) return;
    if ((S.round.queries.length + S.round.reveals.length) !== 1) return;
    nudgeShownThisRound.encourage = true;   // claim it now: the timer is async
    setTimeout(function () {
      if (S && S.round && currentRound()===r && S.round.open && S.phase === 'round') showNudge('encourage', CT.ENCOURAGE.tips.encourage);
    }, 1200);
  }
  function encourageOn() { return !!(P.ui && P.ui.encouragement); }
  function showEncourage(kind, title, msg, okText, alt) {
    $('enc-title').textContent = title;
    $('enc-msg').textContent = msg;
    var ok = $('btn-enc-ok'), altBtn = $('btn-enc-alt');
    ok.textContent = okText || 'Continue';
    var close = function () { $('ov-encourage').classList.remove('show'); };
    ok.onclick = function () { close(); if (alt && alt.onOk) alt.onOk(); };
    if (alt && alt.text) {
      altBtn.style.display = '';
      altBtn.textContent = alt.text;
      altBtn.onclick = function () { close(); if (alt.onAlt) alt.onAlt(); };
    } else {
      altBtn.style.display = 'none';
      altBtn.onclick = null;
    }
    $('ov-encourage').classList.add('show');
  }
  function milestoneFor(r) {
    if (!r || !r.scored) return null;
    var total = P.rounds.scoredPerBlock;
    var n = 0;                                    // this round's ordinal in its half
    for (var i = 0; i <= S.roundPtr && i < PLAN.rounds.length; i++) {
      if (PLAN.rounds[i].scored && PLAN.rounds[i].block === r.block) n++;
    }
    var left = total - n + 1;                     // including this one
    var lastBlock = r.block >= 2;
    if (lastBlock && left === 1) return { key: 'lastRound', left: left };
    if (total >= 6 && left === 3) return { key: 'nearEnd', left: left };
    if (total >= 6 && n === Math.ceil(total / 2)) return { key: 'half', left: left - 1 };
    return null;
  }
  function maybeMilestone() {
    if (!encourageOn()) return;
    var r = currentRound(), m = milestoneFor(r);
    if (!m) return;
    S.milestones = S.milestones || {};
    var seen = r.block + ':' + m.key;
    if (S.milestones[seen]) return;
    S.milestones[seen] = 1;
    var t = CT.ENCOURAGE.milestones[m.key];
    var fill = function (s) { return String(s).replace(/\{left\}/g, m.left); };
    showEncourage('milestone_' + m.key, fill(t.title), fill(t.body), 'Continue', {
      onOk: function () {
        if (S.round && S.round.open) {
          S.round.startedAt = Date.now();
          S.round.lastActionAt = Date.now();
        }
      }
    });
  }
  function clearNudges() { if (nudgeTimer) { clearInterval(nudgeTimer); nudgeTimer = null; } }
  function passiveNudgeText(result) {
    if (result.n_queries + result.n_reveals > 0) { passiveRounds = 0; return null; }
    passiveRounds++;
    if (passiveRounds < 3) return null;
    passiveRounds = 0;
    return 'Your score is the highest open prize minus what you spent. ' +
      'Opening even one position tells you what is really there.';
  }
  function nextRound() {
    S.roundPtr++;
    S.round = null;
    S.lastResult = null;
    if (S.roundPtr >= PLAN.rounds.length) {
      goto(P.ops.exitSurvey ? 'survey' : (P.ops.debrief ? 'debrief' : 'done'));
      return;
    }
    goto('blockintro');
  }

  function openSummary() {


    var r = currentRound();
    var aiOn = r && r.condition === 'AI_ON';
    var html = '<h3>Quick reminder</h3>' +
      '<ul>' +
      '<li>Neighbouring positions differ by at most <b>' + P.env.stepBound + '</b> points.</li>' +
      '<li>Revealing a position costs <b>' + P.costs.revealCost + '</b> points and shows the true prize.</li>' +
      (aiOn ? '<li>Asking the AI costs <b>' + P.costs.queryCost + '</b> points. It knows the true prize ' +
        'at some positions and guesses everywhere else &mdash; you are not told which, or how many. ' +
        'Everything you reveal is added to what it knows.</li>' : '') +
      (bestFoundRule()
        ? '<li>Stopping takes the <b>highest open prize</b> (including prizes open at the start) \u2014 minus everything ' +
          'you spent this round. It never opens a new position.</li>'
        : '<li>Your score is the <b>true prize at the position you stop on</b>, minus everything you spent this round.</li>') +
      '<li>Prizes are drawn afresh every round.</li>' +
      '</ul>';
    $('summary-body').innerHTML = html;
    $('ov-summary').classList.add('show');
    $('btn-summary-close').onclick = closeSummary;
  }
  function closeSummary() {
    $('ov-summary').classList.remove('show');

  }
  function surveyItems() {
    var playedAi = PLAN.rounds.some(function (r) { return r.condition === 'AI_ON'; });
    var items = CT.SURVEY.filter(function (q) { return !(q.aiOnly && !playedAi); });
    return items;
  }
  function showSurvey() {
    var items = surveyItems(), host = $('survey-body'), lastPart = null, html = [];
    items.forEach(function (q, i) {
      if (q.part !== lastPart) {
        lastPart = q.part;
        var pi = CT.PART_INTRO[q.part] || { title: '', note: '' };
        html.push('<h3 class="survey-part">' + esc(pi.title) + '</h3>' +
          (pi.note ? '<p class="muted small">' + esc(pi.note) + '</p>' : ''));
      }
      html.push('<div class="survey-q" data-q="' + esc(q.id) + '">');
      html.push('<div class="sq-prompt">' + (i + 1) + '. ' + esc(tokens(q.prompt)) +
        (q.optional ? ' <span class="muted small">(optional)</span>' : '') + '</div>');
      if (q.type === 'text') {
        html.push('<textarea data-a="' + esc(q.id) + '" rows="3"></textarea>');
      } else if (q.type === 'choice') {
        html.push('<div class="sq-opts">' + q.options.map(function (o, oi) {
          return '<label class="quiz-opt"><input type="radio" name="' + esc(q.id) + '" value="' + oi + '"><span>' + esc(o) + '</span></label>';
        }).join('') + '</div>');
        if (q.followText) html.push('<div class="sq-follow"><label class="small muted">' + esc(q.followText) + '</label>' +
          '<textarea data-a="' + esc(q.id) + '_why" rows="2"></textarea></div>');
      } else if (q.type === 'slider') {
        html.push('<div class="sq-slider"><input type="range" data-a="' + esc(q.id) + '" min="' + q.min + '" max="' + q.max +
          '" value="' + Math.round((q.min + q.max) / 2) + '" step="1">' +
          '<output class="sq-out">' + Math.round((q.min + q.max) / 2) + '</output></div>' +
          '<div class="sq-scale"><span>' + q.min + '</span><span>' + q.max + '</span></div>');
      } else if (q.type === 'multi') {
        html.push('<div class="sq-opts">' + q.options.map(function (o, oi) {
          return '<label class="quiz-opt"><input type="checkbox" name="' + esc(q.id) + '" value="' + oi + '"><span>' + esc(o) + '</span></label>';
        }).join('') + '</div>');
      } else if (q.type === 'numeracy') {
        html.push('<div class="sq-num">' + q.items.map(function (it) {
          return '<div class="sq-numrow"><span>' + esc(it.prompt) + '</span>' +
            '<input type="number" step="any" data-a="' + esc(it.id) + '"><span class="muted small">' + esc(it.suffix || '') + '</span></div>';
        }).join('') + '</div>');
      }
      html.push('</div>');
    });
    host.innerHTML = html.join('');
    host.querySelectorAll('input[type=range]').forEach(function (r) {
      var out = r.parentNode.querySelector('.sq-out');
      r.addEventListener('input', function () { out.textContent = r.value; });
    });
    var multi = CT.SURVEY.filter(function (q) { return q.type === 'multi' && q.exclusive != null; });
    multi.forEach(function (q) {
      host.querySelectorAll('input[name="' + q.id + '"]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          if (+cb.value === q.exclusive && cb.checked) {
            host.querySelectorAll('input[name="' + q.id + '"]').forEach(function (o) { if (o !== cb) o.checked = false; });
          } else if (cb.checked) {
            var ex = host.querySelector('input[name="' + q.id + '"][value="' + q.exclusive + '"]');
            if (ex) ex.checked = false;
          }
        });
      });
    });
    $('survey-feedback').style.display = 'none';
    $('btn-survey').onclick = function () { submitSurvey(items); };
    show('s-survey');
  }
  function submitSurvey(items) {
    var host = $('survey-body'), answers = {}, missing = [];
    items.forEach(function (q) {
      if (q.type === 'text') {
        answers[q.id] = (host.querySelector('[data-a="' + q.id + '"]') || {}).value || '';
      } else if (q.type === 'choice') {
        var pick = host.querySelector('input[name="' + q.id + '"]:checked');
        answers[q.id] = pick ? q.options[+pick.value] : '';
        if (!pick && !q.optional) missing.push(q.id);
        if (q.followText) answers[q.id + '_why'] = (host.querySelector('[data-a="' + q.id + '_why"]') || {}).value || '';
      } else if (q.type === 'slider') {
        answers[q.id] = +(host.querySelector('[data-a="' + q.id + '"]') || {}).value;
      } else if (q.type === 'multi') {
        var picks = [];
        host.querySelectorAll('input[name="' + q.id + '"]:checked').forEach(function (cb) { picks.push(q.options[+cb.value]); });
        answers[q.id] = picks.join('; ');
        if (!picks.length && !q.optional) missing.push(q.id);
      } else if (q.type === 'numeracy') {
        q.items.forEach(function (it) {
          var v = (host.querySelector('[data-a="' + it.id + '"]') || {}).value;
          answers[it.id] = (v === '' || v == null) ? '' : +v;
          if ((v === '' || v == null) && !q.optional) missing.push(it.id);
        });
      }
    });
    missing = missing.filter(function (id) {
      var q = CT.SURVEY.filter(function (x) { return x.id === id || (x.items || []).some(function (i) { return i.id === id; }); })[0];
      return q && q.type !== 'text';
    });
    if (missing.length) {
      $('survey-feedback').textContent = 'Please answer the ' + missing.length + ' remaining question' + (missing.length === 1 ? '' : 's') + ' — only the free-text items are optional.';
      $('survey-feedback').style.display = 'block';
      var first = host.querySelector('.survey-q[data-q="' + missing[0].replace(/[a-c]$/, '') + '"]') || host.querySelector('.survey-q');
      if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    goto(P.ops.debrief ? 'debrief' : 'done');
  }
  function showDebrief() {
    $('survey-body').replaceChildren();
    $('debrief-body').innerHTML = prose(tokens(CT.DEBRIEF));
    $('debrief-plot').innerHTML = '';
    $('debrief-caption').innerHTML = '';
    $('debrief-round').textContent = '';
    $('btn-debrief').onclick = function () { goto('done'); };
    show('s-debrief');
    pickDebriefRound().then(renderDebriefPlot, function () {});
  }
  function renderDebriefPlot(pick) {
    var host = $('debrief-plot');
    host.innerHTML = '';
    if (pick) {
      var c = window.SVChart.create(host, { positions: P.env.positions });
      c.render({
        showTruth: true, truth: pick.truth,
        showAiCurve: true, aiCurve: pick.curve,
        showAnchors: true, anchors: pick.anchors,
        preOpened: pick.pre, revealed: pick.revealed, asked: pick.asked,
        nominated: pick.nominated
      });
      $('debrief-caption').innerHTML =
        '<span class="lg"><i class="sw truth"></i> the true prizes</span>' +
        '<span class="lg"><i class="sw aicurve"></i> what the AI would have said everywhere</span>' +
        '<span class="lg"><i class="sw anchor"></i> the positions it actually knew</span>' +
        ((pick.pre && pick.pre.length)
          ? '<span class="lg"><i class="sw pre"></i> open at the start</span>' : '') +
        ((pick.asked && pick.asked.length)
          ? '<span class="lg"><i class="sw ask"></i> the answers you paid for</span>' : '') +
        ((pick.revealed && pick.revealed.length)
          ? '<span class="lg"><i class="sw rev"></i> what you revealed</span>' : '');
      $('debrief-round').textContent = 'Your round ' + pick.round_index + ' (part ' + pick.block + ').';
    }
  }
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('ov-summary').classList.contains('show')) { closeSummary(); return; }
      if (!S || S.phase !== 'round' || !S.round || !S.round.open) return;
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (tag === 'INPUT') return;
      if (e.key === 'ArrowLeft') { setSel(sel - 1, 'arrow'); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { setSel(sel + 1, 'arrow'); e.preventDefault(); }
    });
// Native option popups do not consistently expose hover events. Keep the
// original select as the value source and progressively enhance the two menus.
function explainChoices(id, descriptions) {
  const select=$(id), label=select.parentElement;
  const box=document.createElement('div');
  box.className='choice';
  box.innerHTML='<span id="'+id+'-label"></span>'+
    '<button type="button" class="choice-toggle" aria-haspopup="listbox" aria-expanded="false" aria-controls="'+id+'-list" aria-labelledby="'+id+'-label '+id+'-value"><span id="'+id+'-value"></span></button>'+
    '<div class="choice-popup" hidden><div role="listbox" tabindex="-1" id="'+id+'-list" aria-labelledby="'+id+'-label"></div>'+
    '<div class="choice-note" role="status" id="'+id+'-help"></div></div>';
  label.after(box);
  label.hidden=true;
  $(id+'-label').textContent=label.firstChild.textContent;
  const toggle=box.querySelector('button'), panel=box.querySelector('.choice-popup');
  const list=$(id+'-list'), help=$(id+'-help'), value=$(id+'-value');
  value.textContent=select.selectedOptions[0].textContent;
  let active=select.selectedIndex;
  const rows=Array.from(select.options,(o,i)=>{
    const row=document.createElement('div');
    row.id=id+'-opt-'+i;
    row.setAttribute('role','option');
    row.setAttribute('aria-selected',String(o.selected));
    row.setAttribute('aria-description',descriptions[o.value]);
    row.textContent=o.textContent;
    row.onpointerenter=()=>preview(i);
    row.onclick=()=>commit(i);
    list.append(row);
    return row;
  });
  function preview(i){
    active=(i+rows.length)%rows.length;
    rows.forEach((row,n)=>row.classList.toggle('highlight',n===active));
    list.setAttribute('aria-activedescendant',rows[active].id);
    help.textContent=descriptions[select.options[active].value];
  }
  function close(restore){
    panel.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    if(restore)toggle.focus({preventScroll:true});
  }
  function open(){
    panel.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    preview(select.selectedIndex);
    list.focus({preventScroll:true});
    if(panel.getBoundingClientRect().bottom>innerHeight)panel.scrollIntoView({block:'nearest'});
  }
  function commit(i){
    const changed=i!==select.selectedIndex;
    select.selectedIndex=i;
    value.textContent=select.options[i].textContent;
    rows.forEach((row,n)=>row.setAttribute('aria-selected',String(i===n)));
    close(true);
    if(changed)select.dispatchEvent(new Event('change'));
    if(matchMedia('(hover: none)').matches){
      $('touch-note').hidden=false;
      $('touch-note').textContent=value.textContent+' — '+descriptions[select.value];
    }
  }
  toggle.onclick=()=>panel.hidden?open():close(true);
  box.addEventListener('keydown',e=>{
    if(e.key==='Tab'){close(false);return;}
    if(!['ArrowDown','ArrowUp','Home','End','Escape','Enter',' '].includes(e.key))return;
    if(panel.hidden && ['Enter',' ','Escape'].includes(e.key))return;
    e.preventDefault();
    e.stopPropagation();
    if(panel.hidden){open();return;}
    if(e.key==='Escape')close(true);
    else if(e.key==='Enter'||e.key===' ')commit(active);
    else preview(e.key==='Home'?0:e.key==='End'?rows.length-1:active+(e.key==='ArrowDown'?1:-1));
  });
  document.addEventListener('pointerdown',e=>{if(!box.contains(e.target))close(false);});
  document.addEventListener('focusin',e=>{if(!box.contains(e.target))close(false);});
}
function setupChoices(){
  const aiText=k=>'The AI starts with '+k+' private prizes plus any open prizes. It learns from each reveal. Asking costs 2 points and gives an estimate that may be wrong.';
  explainChoices('treatment',{
    OFF:'Search on your own. Each reveal costs 4 points and shows the true prize. Keep the highest open prize, including any open at the start, minus your costs.',
    SPARSE:aiText(P.ai.sparseK),
    DENSE:aiText(P.ai.denseK)
  });
  explainChoices('shape',{
    OPEN:'All 100 prizes are hidden. Choose where to make your first reveal.',
    FRONTIER:'Four prizes near the middle are open for free and count towards your score. Most unexplored positions lie beyond the outermost open prizes.',
    BALANCED:'Three prizes count from the start, one near each end and one near the middle. You can search between them or explore beyond them.',
    GAP:'Three prizes count from the start, with two very close to the ends. Almost all unexplored positions lie in the two wide gaps between them.'
  });
}

const mode = location.hash === '#task' ? 'task' : location.hash === '#instructions' ? 'instructions' : 'study';
window.addEventListener('hashchange',()=>location.reload());
window.addEventListener('pageshow',e=>{ if(e.persisted) location.reload(); });
const choose = id => $(id).value;
const option = (id,name,value) => $(id).add(new Option(name,value));
const sections = [
  ...CT.INSTRUCTIONS.map((p,i)=>['instructions',i,p.title]),
  ['quiz',0,'Quick check'],
  ...CT.AI_INSTRUCTIONS.map((p,i)=>['aiinstructions',i,p.title]),
  ['aiquiz',0,'Quick check — the AI']
];
function newPlan() {
  const sequence='A'; // Part 1 always unaided, Part 2 always AI-assisted.
  const code='READER'; // Same reproducible within-part shuffle in all public views.
  S={sequence,code,roundPtr:0,results:[],totalScore:0,buttonOrder:mode==='study' && Math.random()<.5?'reveal_first':'ask_first'};
  PLAN={rounds:B.plan(code,sequence)};
}
function showConsent(){
  $('consent-body').innerHTML=prose(CT.CONSENT);
  const box=$('consent-box'), btn=$('btn-consent');
  box.checked=false;
  box.onchange=()=>btn.disabled=!box.checked;
  btn.onclick=()=>goto('registration');
  show('s-consent');
}
function showRegistration(){
  $('reg-body').innerHTML=CT.REGISTRATION.map(q=>'<fieldset class="quiz-q"><legend>'+esc(q.prompt)+'</legend>'+q.options.map(o=>'<label class="quiz-opt"><input type="radio" name="'+esc(q.id)+'">'+esc(o)+'</label>').join('')+'</fieldset>').join('');
  $('btn-reg').onclick=()=>{ $('reg-body').replaceChildren(); goto('instructions'); };
  show('s-registration');
}
function pickDebriefRound(){
  if(!review)return Promise.resolve(null);
  return B.debriefRound(S.code,S.sequence,review.index,review.revealed).then(d=>({...d,...review}));
}
function showDone(){
  clearNudges();
  $('total').textContent='You scored '+S.totalScore+' points across the 24 scored rounds.';
  show('s-done');
  document.querySelectorAll('.screen:not(#s-done)').forEach(el=>el.remove());
  S=PLAN=review=chart=B=null;
}
function browse(){
  newPlan();
  const [phase,index]=sections[+choose('section')];
  S.instrIdx=S.aiInstrIdx=index;
  goto(phase);
}
function buildRoundMenu(){
  newPlan();
  let group, lastBlock, practice=0, scored=0;
  PLAN.rounds.forEach((r,index)=>{
    if(r.block!==lastBlock){
      lastBlock=r.block;
      practice=scored=0;
      group=document.createElement('optgroup');
      group.label='Part '+r.block;
      $('round').append(group);
    }
    const label=r.scored?'Round '+(++scored):'Practice '+(++practice);
    group.append(new Option('Part '+r.block+' · '+label,String(index)));
  });
}
function play(event){
  clearTimeout(flashAnswer._t);
  $('answer-flash').className='answer-flash';
  clearNudges();
  hideNudge();
  document.querySelectorAll('.overlay').forEach(el=>el.classList.remove('show'));
  if (event?.target === $('treatment') && $('keep-progress').checked &&
      S.phase === 'round' && S.round?.open) {
    Object.assign(currentRound(), B.switchTreatment(choose('treatment')));
    S.round.displayAnswers = B.comparisonAnswers();
    S.round.freeAnswers = S.round.displayAnswers.slice();
    buildRoundUI();
    updateReader('s-round');
    togglePrivatePoints();
    return;
  }
  $('show-truth').checked = false;
  $('show-curve').checked = false;
  newPlan();
  S.keepPrivate=event?.type==='change' && event.target!==$('round') && $('show-private').checked;
  S.roundPtr=Number(choose('round'));
  // The backend caches the original plan. Keep rendered overrides local.
  PLAN.rounds=PLAN.rounds.slice();
  PLAN.rounds[S.roundPtr]={...currentRound()};
  $('touch-note').hidden=true;
  goto('round');
}

function renderPairs() {
  const panel = $('answer-pairs');
  const rows = $('pair-rows');
  const visible = $('keep-progress').checked && S.phase === 'round' &&
    currentRound().condition === 'AI_ON' && S.round.queries.length > 0;
  panel.hidden = !visible;
  rows.replaceChildren();
  if (!visible) return;
  for (const q of S.round.queries.slice().reverse()) {
    const row = rows.insertRow();
    for (const n of [q.pos, q.pair.sparse, q.pair.dense]) row.insertCell().textContent = n;
  }
  rows.parentElement.parentElement.scrollTop = 0;
}
function updateReader(id){
  const reading=mode==='instructions' && ['s-instructions','s-quiz','s-aiinstructions','s-aiquiz'].includes(id);
  $('selectors').hidden=!(mode==='task'||reading);
  if(reading){
    const examples={
      'instructions1':['Position 40 holds 50 points. Its neighbour at 41 must hold between 40 and 60.',{selected:41,revealed:[{pos:40,val:50}]}],
      'instructions3':['The free starting prize of 72 beats your reveal of 54. You keep 72 minus 4, for a score of 68.',{preOpened:[{pos:70,val:72}],revealed:[{pos:20,val:54}]}],
      'aiinstructions1':['If the nearest known prizes are 40 and 80, the AI estimates 60 halfway between them.',{preOpened:[{pos:20,val:40},{pos:80,val:80}],asked:[{pos:50,val:60}]}],
      'aiinstructions2':['The diamond shows an estimate of 60. Revealing the prize gives 48 and teaches the AI the true value.',{asked:[{pos:50,val:60}],revealed:[{pos:50,val:48}]}]
    };
    const example=examples[S.phase+(S.phase==='instructions'?S.instrIdx:S.aiInstrIdx)];
    if(example){
      const fig=document.createElement('figure');
      fig.className='example';
      $(S.phase==='instructions'?'instr-body':'ai-body').append(fig);
      window.SVChart.create(fig,{positions:100}).render(example[1]);
      const caption=document.createElement('figcaption');
      caption.textContent=example[0];
      fig.append(caption);
    }
    const idx=S.phase==='instructions'?S.instrIdx:S.phase==='aiinstructions'?S.aiInstrIdx:0;
    $('section').value=sections.findIndex(([p,i])=>p===S.phase && i===idx);
  }
  if(mode==='task'){
    $('compare-view').hidden=id!=='s-round';
    if (id === 's-round') renderPairs();
    const summary = $('free-answers');
    const estimates = id === 's-round' && $('keep-progress').checked && S.round.freeAnswers;
    summary.hidden = !estimates?.length;
    summary.replaceChildren();
    if (estimates?.length) {
      const label = document.createElement('strong');
      label.textContent = (choose('treatment') === 'DENSE' ? 'Dense' : 'Sparse') +
        ' AI estimates when you switched · No extra cost · Position → estimate';
      summary.append(label);
      for (const {pos, val} of estimates) {
        const item = document.createElement('span');
        item.textContent = pos + ' → ' + val;
        summary.append(item);
      }
    }
    const available=id==='s-round' && currentRound().condition==='AI_ON';
    $('plot-options').hidden=id!=='s-round';
    $('curve-option').hidden=!available;
    if (!available) $('show-curve').checked=false;
    $('private-view').hidden=!available;
    if(!available){
      privatePoints=[];
      $('show-private').checked=false;
      $('private-values').replaceChildren();
      $('private-values').hidden=true;
    }
  }
  if(mode==='task' && id==='s-round'){
    $('round-label').textContent=$('round').selectedOptions[0].textContent;
    $('side-round-n').textContent='Round '+(S.roundPtr+1)+' of '+PLAN.rounds.length;
    $('side-round-n').parentElement.removeAttribute('title');
    $('side-round-left').textContent='';
    $('rules').disabled=false;
  }
  if(mode==='task' && id==='s-interstitial'){
    $('rules').disabled=true;
    const last=S.roundPtr===PLAN.rounds.length-1;
    $('btn-continue').textContent=last?'Return to first round':'Next round';
    $('btn-continue').onclick=()=>{
      $('round').selectedIndex=last?0:S.roundPtr+1;
      play();
    };
  }
}
$('skip').onclick=()=>goto('debrief');
document.documentElement.style.setProperty('--cost-reveal',P.ui.costColorReveal);
document.documentElement.style.setProperty('--cost-query',P.ui.costColorQuery);
if(mode==='task'){
  $('page-title').textContent='Try a search task';
  $('task').hidden=false;
  $('show-private').onchange=togglePrivatePoints;
  $('show-truth').onchange=$('show-curve').onchange=renderRound;
  $('keep-progress').onchange=()=>{
    clearTimeout(flashAnswer._t);
    $('answer-flash').className='answer-flash';
    updateReader('s-round');
  };
  setupChoices();
  buildRoundMenu();
  $('treatment').onchange=$('shape').onchange=$('round').onchange=play;
  $('restart').onclick=play;
  $('rules').onclick=openSummary;
  play();
}else if(mode==='instructions'){
  $('page-title').textContent='Read instructions';
  $('reading').hidden=false;
  sections.forEach(([phase,i,name],n)=>option('section',(n+1)+'. '+name,n));
  $('section').onchange=browse;
  browse();
}else{
  newPlan();
  goto('consent');
}
})();
