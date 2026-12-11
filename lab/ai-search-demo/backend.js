window.SVBackend = (function () {
  'use strict';

  var Pool = window.SVPool, Specs = window.SVSpecs, Ai = window.SVAi;

  // ------------------------------------------------------------------------
  //  LOCAL — the client computes
  // ------------------------------------------------------------------------
  function localBackend(o) {
    // Closure-only. Never assigned to window, never written into the DOM.
    var pool = Pool.buildPool(o.params.env, o.params.env.generatorSeed);
    var specs = o.specs && o.specs.length ? o.specs
      : Specs.buildSpecs(pool, o.params, o.specSeed || null);
    var P = o.params;
    var plan = null, cur = null;

    function ensurePlan(code, sequence) {
      if (!plan || plan.code !== code || plan.sequence !== sequence) {
        plan = Specs.sessionPlan(specs, code, sequence, P);
        plan.code = code; plan.sequence = sequence;
      }
      return plan;
    }

    // Quick play holds the round's prize map fixed. Separate deterministic
    // draws keep the layout independent of AI density, in either edit order.
    function quickRound(base, settings) {
      const spec = base.spec;
      const {shape, treatment} = settings;
      const k = treatment === 'OFF' ? 0 : Specs.densityK(treatment, P);
      const positions = shape === spec.seed_shape ? spec.pre_opened
        : Specs.placeSeeds(shape, Pool.rngFrom(spec.spec_id + '/layout/' + shape), P);
      const anchors = !k ? [] : treatment === spec.ai_density ? spec.ai_anchors
        : Specs.placeAnchors(k, Pool.rngFrom(spec.spec_id + '/ai/' + treatment), P);
      return {
        ...base, condition: k ? 'AI_ON' : 'AI_OFF',
        spec: {...spec, seed_shape: shape, pre_opened: positions,
          ai_density: treatment, ai_k: k, ai_anchors: anchors}
      };
    }

    function currentAnchors(spec = cur.spec) {
      return Ai.anchorSet(spec.ai_anchors, spec.pre_opened,
        cur.reveals.map(x => x.pos), cur.map);
    }

    return {
      mode: 'local',
      canSeeTruth: true,
      specs: specs,
      plan: function (code, sequence) { return ensurePlan(code, sequence).rounds; },

      claimCode: function () { return Promise.resolve({ ok: true, local: true }); },

      startRound: function (code, sequence, roundIndex, settings) {
        var r = ensurePlan(code, sequence).rounds[roundIndex - 1];
        if (!r) return Promise.reject(new Error('no such round'));
        if (settings) r = quickRound(r, settings);
        var map = pool[r.spec.mapping_index];
        cur = {
          roundIndex: roundIndex, spec: r.spec, map: map,
          queries: [], reveals: [], applied: {}
        };
        return Promise.resolve({
          spec_id: r.spec.spec_id, block: r.block, condition: r.condition,
          scored: r.scored, seed_shape: r.spec.seed_shape, ai_density: r.spec.ai_density,
          ai_k: r.spec.ai_k, round_index: roundIndex, total_rounds: plan.rounds.length,
          pre_opened: r.spec.pre_opened.map(function (p) { return { pos: p, val: map[p - 1] }; })
        });
      },

      // Only replace the model. The same reveal history trains it and the
      // complete action history still determines the final score.
      switchTreatment: function (treatment) {
        const base = plan.rounds[cur.roundIndex - 1];
        const next = quickRound(base, {shape: cur.spec.seed_shape, treatment});
        cur.spec = next.spec;
        return {condition: next.condition, ai_density: treatment, ai_k: cur.spec.ai_k};
      },

      // Compute a read-only pair before the next reveal, even if comparison
      // is enabled later. Neither estimate creates another paid action.
      pairedEstimates: function (pos) {
        const base = plan.rounds[cur.roundIndex - 1];
        const predict = treatment => {
          const {spec} = quickRound(base, {shape: cur.spec.seed_shape, treatment});
          return Ai.aiAnswer(currentAnchors(spec), pos, P.ai.answerRounding);
        };
        return {sparse: predict('SPARSE'), dense: predict('DENSE')};
      },

      // Only paid questions enter the ledger. Recompute each distinct estimate
      // against the new model and all prizes open at the time of the switch.
      comparisonAnswers: function () {
        if (!cur.spec.ai_k || !cur.queries.length) return [];
        const anchors = currentAnchors();
        const positions = new Set(cur.queries.map(q => q.pos));
        return Array.from(positions, pos => ({
          pos, val: Ai.aiAnswer(anchors, pos, P.ai.answerRounding)
        })).sort((a, b) => a.pos - b.pos);
      },

      act: function (action, position, actionId) {
        if (!cur) return Promise.reject(new Error('round not started'));
        if (cur.applied[actionId] != null) return Promise.resolve({ value: cur.applied[actionId] });
        var value;
        if (action === 'query') {
          var anchors = currentAnchors();
          value = Ai.aiAnswer(anchors, position, P.ai.answerRounding);
          cur.queries.push({ pos: position, val: value });
        } else {
          value = cur.map[position - 1];
          cur.reveals.push({ pos: position, val: value });
        }
        cur.applied[actionId] = value;
        return Promise.resolve({ value: value });
      },

      // Settled by Specs.settle, the SAME function the Cloud Function runs, so
      // the two modes cannot drift on the one thing a client must never decide.
      nominate: function (position) {
        if (!cur) return Promise.reject(new Error('round not started'));
        var st = Specs.settle(P, {
          // The free starting prizes count toward the maximum, never toward paid reveals.
          map: cur.map, preOpened: cur.spec.pre_opened,
          reveals: cur.reveals, queries: cur.queries, position: position
        });
        return Promise.resolve({
          trueValue: st.trueValue,
          nominatedPosition: st.position,
          nominationType: st.nominationType,
          stopRule: st.rule,
          score: st.score, raw_score: st.raw_score, totalCost: st.totalCost,
          nQueries: cur.queries.length, nReveals: cur.reveals.length
        });
      },

      // The debrief redraws one of the participant's OWN rounds with the true
      // prizes beside what the AI told them (§16.7). Locally that is just a
      // lookup; the caller says which round and what happened in it.
      debriefRound: function (code, sequence, roundIndex, revealed) {
        var r = ensurePlan(code, sequence).rounds[roundIndex - 1];
        if (!r) return Promise.resolve(null);
        var map = pool[r.spec.mapping_index];
        var anchors = Ai.anchorSet(r.spec.ai_anchors, r.spec.pre_opened,
          (revealed || []).map(function (x) { return x.pos; }), map);
        var curve = [];
        for (var p = 1; p <= P.env.positions; p++) curve.push(Ai.aiAnswerRaw(anchors, p));
        return Promise.resolve({
          round_index: roundIndex, block: r.block, truth: map, curve: curve,
          anchors: r.spec.ai_anchors.map(function (q) { return { pos: q, val: map[q - 1] }; }),
          pre: r.spec.pre_opened.map(function (q) { return { pos: q, val: map[q - 1] }; })
        });
      },

      // Testing view only, and only in local mode — the sandbox is always local.
      peek: function () {
        if (!cur) return null;
        var anchors = currentAnchors();
        var curve = [];
        for (var p = 1; p <= P.env.positions; p++) curve.push(Ai.aiAnswerRaw(anchors, p));
        return {
          truth: cur.map, curve: curve, anchors: anchors,
          privateAnchors: cur.spec.ai_anchors.map(function (q) { return { pos: q, val: cur.map[q - 1] }; })
        };
      }
    };
  }
  return {create: localBackend};
})();
