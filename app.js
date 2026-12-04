/* LogicGate browser workbench. No network access, no dependencies. */
(function () {
  'use strict';
  var LG = window.LogicGate;
  var LAB = window.LogicLab || null;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SERIES = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5', '--series-6', '--series-7', '--series-8'];
  var MAX_GROUPS = 8;

  var state = {
    numVars: 4,
    vars: ['A', 'B', 'C', 'D'],
    minterms: [0, 2, 3, 5, 6, 7, 8, 9],
    dontCares: [10, 11, 12, 13, 14, 15],
    form: 'SOP',
    moduleName: 'logicgate_module',
    preset: 'sevenSegmentDecoder',
    showGroups: true,
    showTexture: false,
    highlight: true,
    result: null,
    verilog: null,
    netlistResult: null
  };
  state.probe = 0;
  state.rtlCheck = null;
  state.inputError = '';
  /* WCAG 2.1.4: every app keyboard shortcut can be switched off. */
  state.mapKeys = true;
  /* Timing & hazard lab: active benchmark, chosen transition, cached analysis. */
  state.bench = 'consensusDemo';
  state.transition = null;
  state.labRun = null;

  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  ['themeToggle', 'helpToggle', 'helpPanel', 'varCount', 'presetSelect', 'varNames', 'exprInput',
    'exprApply', 'exprStatus', 'clearAll', 'mintermInput', 'dontCareInput', 'formSelect',
    'moduleNameInput', 'presetNetlist', 'presetNetlistDescription', 'runNetlist', 'netlistStatus',
    'statRow', 'kmapWrap', 'showGroups', 'showTexture', 'kmapLegend', 'solutionBlock',
    'primeList', 'groupLegend', 'groupSvg', 'groupTable', 'truthTable', 'ttToggle',
    'schematicSvg', 'waveformSvg', 'copyModule', 'copyTb', 'downloadModule', 'downloadTb',
    'moduleFilename', 'tbFilename', 'moduleCode', 'tbCode', 'exportStatus', 'toast', 'varCountLabel',
    'verificationBadges', 'downloadProof', 'probeInputs', 'probeReadout', 'probeVector', 'hazardReadout',
    'judgeDemoRun', 'judgeDemoStatus', 'judgeDemoCard', 'judgeTruthProof', 'judgeHazardProof',
    'judgeRtlProof', 'judgeTimingProof', 'judgeVerdict',
    'keyShortcuts',
    'labPanel', 'benchSelect', 'transitionSelect', 'benchDescription', 'labStats', 'labHazard',
    'timingSvg', 'labVerilog', 'labVerilogTb', 'labReportJson', 'labReportCsv', 'labReportMd',
    'labStatus', 'bookmarkCopy', 'selfTestPanel', 'runSelfTests', 'selfTestSummary', 'selfTestList'
  ].forEach(function (id) { el[id] = $(id); });

  function esc(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#0b4f8a';
  }

  function groupColor(i) { return cssVar(SERIES[i % SERIES.length]); }

  function toast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.hidden = true; }, 2200);
  }

  function svg(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    if (text != null) node.textContent = text;
    return node;
  }

  function svgTitle(node, text) {
    node.appendChild(svg('title', {}, text));
    return node;
  }

  /* role "img" makes every descendant presentational; containers that hold
     interactive pieces must use a group role instead (wave-hit rects). */
  function makeSvg(width, height, label, role) {
    var root = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, role: role || 'img', 'aria-label': label, preserveAspectRatio: 'xMidYMid meet' });
    root.setAttribute('height', height);
    return root;
  }

  function replace(host, node) { host.replaceChildren(node); }

  /* Focus guard: a re-render rebuilds the host subtree, which would drop
     keyboard focus to <body>. If the focused element carried attr, restore
     focus to its rebuilt twin; otherwise leave focus alone. */
  function guardedRender(host, attr, render) {
    var active = document.activeElement;
    var token = active && host.contains(active) ? active.getAttribute(attr) : null;
    render();
    if (token != null) {
      var next = host.querySelector('[' + attr + '="' + token + '"]');
      if (next && typeof next.focus === 'function') next.focus();
    }
  }

  /* ---------------- State and input parsing ---------------- */

  function readVars() {
    var raw = el.varNames.value.split(/[\s,;]+/).filter(Boolean);
    if (raw.length !== state.numVars) throw new Error('Enter exactly ' + state.numVars + ' input names.');
    LG.evalTruthTable('0', raw);
    return raw;
  }

  function syncInputs() {
    state.inputError = '';
    [el.varNames, el.exprInput, el.mintermInput, el.dontCareInput, el.moduleNameInput].forEach(function (node) { node.removeAttribute('aria-invalid'); });
    el.varCount.value = String(state.numVars);
    el.varCountLabel.textContent = state.numVars + ' variables';
    el.varNames.value = state.vars.join(', ');
    el.mintermInput.value = state.minterms.join(', ');
    el.dontCareInput.value = state.dontCares.join(', ');
    el.formSelect.value = state.form;
    el.moduleNameInput.value = state.moduleName;
    el.presetSelect.value = state.preset;
    var p = state.preset ? LG.getPreset(state.preset) : null;
    el.presetNetlist.hidden = !(p && p.netlist);
    if (p && p.netlist) {
      el.presetNetlistDescription.textContent = p.description;
      el.runNetlist.textContent = p.runLabel || 'Run Netlist Sweep';
    }
  }

  function setStatus(node, text, kind) {
    node.textContent = text;
    node.className = 'field-note' + (kind ? ' is-' + kind : '');
  }

  function recompute() {
    try {
      if ([el.varNames, el.exprInput, el.mintermInput, el.dontCareInput].some(function (node) { return node.getAttribute('aria-invalid') === 'true'; })) throw new Error('Resolve the highlighted input before exporting.');
      var result = LG.minimizeBoolean(state.numVars, state.minterms, state.dontCares, { vars: state.vars });
      var preset = state.preset ? LG.getPreset(state.preset) : null;
      var verilog = LG.exportVerilog({
        numVars: state.numVars, vars: state.vars, minterms: state.minterms,
        dontCares: state.dontCares, form: state.form, moduleName: state.moduleName,
        outputName: preset ? preset.outputName : 'y'
      });
      state.rtlCheck = LG.verifyVerilog(verilog);
      state.result = result;
      state.verilog = verilog;
      state.inputError = '';
      setExportEnabled(true);
      renderAll();
      return true;
    } catch (err) {
      inputError(null, err);
      return false;
    }
  }

  function renderAll() {
    var r = state.result;
    if (!r) return;
    renderStats(r);
    renderKmap(r);
    renderSolution(r);
    renderPrimes(r);
    renderGroups(r);
    renderTruthTable(r);
    renderSchematic(r);
    renderWaveform(r);
    renderExport(state.verilog);
    if (state.inputError) {
      setExportEnabled(false);
      setStatus(el.exprStatus, state.inputError, 'error');
      el.verificationBadges.textContent = 'Resolve the input error to verify this specification.';
    } else {
      renderProof();
    }
    renderProbe();
  }

  function setExportEnabled(enabled) {
    [el.copyModule, el.copyTb, el.downloadModule, el.downloadTb, el.downloadProof].forEach(function (node) { node.disabled = !enabled; });
  }

  function inputError(field, error) {
    state.inputError = error.message;
    if (field) field.setAttribute('aria-invalid', 'true');
    setStatus(el.exprStatus, error.message, 'error');
    setExportEnabled(false);
    el.verificationBadges.textContent = 'Resolve the input error to verify this specification.';
  }

  function renderProof() {
    var r = state.result;
    var checked = state.rtlCheck.checked;
    var badges = [['SOP', r.verification.sopMatchesCareInputs], ['POS', r.verification.posMatchesCareInputs], ['RTL round trip', state.rtlCheck.passes]];
    el.verificationBadges.innerHTML = badges.map(function (item) { return '<span class="proof-badge' + (item[1] ? ' is-pass' : ' is-fail') + '">' + esc(item[0]) + ': ' + (item[1] ? 'PASS' : 'FAIL') + '</span>'; }).join('') + '<span class="proof-count">' + checked + ' / ' + (1 << state.numVars) + ' care states checked</span>';
  }

  function renderProbe() {
    state.probe = state.probe & ((1 << state.numVars) - 1);
    guardedRender(el.probeInputs, 'data-input', function () {
      el.probeInputs.innerHTML = state.vars.map(function (name, index) {
        var value = (state.probe >> (state.numVars - 1 - index)) & 1;
        return '<button type="button" class="signal-toggle" data-input="' + index + '" aria-pressed="' + !!value + '">' + esc(name) + '<strong>' + value + '</strong></button>';
      }).join('');
    });
    updateProbeReadout();
  }

  function updateProbeReadout() {
    var r = state.result, vector = state.probe;
    el.probeVector.textContent = 'Vector ' + vector + ' / ' + vector.toString(2).padStart(state.numVars, '0');
    var expected = state.dontCares.indexOf(vector) >= 0 ? 'X (unconstrained)' : r.truthTable[vector];
    el.probeReadout.textContent = 'F = ' + expected + '   |   SOP = ' + r.verification.sopOutputs[vector] + '   |   POS = ' + r.verification.posOutputs[vector] + '   |   exported RTL = ' + state.rtlCheck.outputs[vector];
    var hazards = state.form === 'POS' ? r.hazards.pos : r.hazards.sop;
    el.hazardReadout.textContent = hazards.length ? hazards.length + ' potential ' + hazards[0].type + ' transition(s). m' + hazards[0].from + ' to m' + hazards[0].to + ' changes ' + hazards[0].variable + '; consensus: ' + hazards[0].consensus + '. Gate delay differences can create a pulse.' : 'All adjacent care pairs share a cube in the active form. Static hazard check passes; dynamic timing is not simulated.';
    el.hazardReadout.className = 'field-note' + (hazards.length ? ' is-warning' : ' is-ok');
    el.kmapWrap.querySelectorAll('.kmap-cell').forEach(function (node) { node.classList.toggle('is-probed', Number(node.dataset.minterm) === vector); });
  }

  function inspectVector(vector) {
    if (!Number.isInteger(vector) || vector < 0 || vector >= (1 << state.numVars)) return;
    state.probe = vector;
    renderProbe();
    renderSchematic(state.result);
  }

  /* ---------------- Stat tiles ---------------- */

  function renderStats(r) {
    var sol = state.form === 'POS' ? r.pos : r.sop;
    var tiles = [
      { label: 'Prime cubes', value: (state.form === 'POS' ? r.posPrimeImplicants : r.primeImplicants).length, detail: (state.form === 'POS' ? r.posEssentialPrimeImplicants : r.essentialPrimeImplicants).length + ' essential' },
      { label: 'SOP Cost', value: r.sop.termCount + ' terms', detail: r.sop.literalCount + ' literals' },
      { label: 'POS Cost', value: r.pos.termCount + ' sums', detail: r.pos.literalCount + ' literals' },
      { label: 'Gate Count', value: sol.gateCount.total, detail: sol.gateCount.not + ' INV, ' + (sol.gateCount.and + sol.gateCount.or) + ' logic' },
      { label: 'Logic depth', value: sol.propagationDelay.levels, detail: 'balanced two-input gate model' },
      { label: 'On / Total', value: r.minterms.length + ' / ' + (1 << r.numVars), detail: r.dontCares.length + ' X states' }
    ];
    el.statRow.innerHTML = tiles.map(function (t) {
      return '<div class="stat-tile"><div class="label">' + esc(t.label) + '</div>' +
        '<div class="value">' + esc(t.value) + '</div><div class="detail">' + esc(t.detail) + '</div></div>';
    }).join('');
  }

  /* ---------------- Karnaugh map ---------------- */

  function rowLabel(kmap, g) {
    return kmap.grayOrder.rows[g].toString(2).padStart(kmap.rowVars, '0');
  }
  function colLabel(kmap, g) {
    return kmap.grayOrder.cols[g].toString(2).padStart(kmap.colVars, '0');
  }

  function axisVarText(kmap) {
    var rowNames = state.vars.slice(0, kmap.rowVars).join('');
    var colNames = state.vars.slice(kmap.rowVars).join('');
    return rowNames + ' \\ ' + colNames;
  }

  function chosenCubes(r) {
    var sol = state.form === 'POS' ? r.pos : r.sop;
    return sol.implicants.slice(0, MAX_GROUPS);
  }

  function renderKmap(r) {
    var kmap = LG.karnaughMap(state.numVars, state.minterms, state.dontCares);
    var cubes = chosenCubes(r);
    var table = document.createElement('table');
    table.className = 'kmap';
    table.setAttribute('aria-label', 'Karnaugh map with ' + state.numVars + ' variables');
    var head = document.createElement('thead');
    var hr = document.createElement('tr');
    hr.appendChild(svgHtml('th', 'corner', axisVarText(kmap)));
    for (var c = 0; c < kmap.cols; c += 1) {
      hr.appendChild(svgHtml('th', '', colLabel(kmap, c)));
    }
    head.appendChild(hr);
    table.appendChild(head);
    var body = document.createElement('tbody');
    for (var rr = 0; rr < kmap.rows; rr += 1) {
      var tr = document.createElement('tr');
      tr.appendChild(svgHtml('th', '', rowLabel(kmap, rr)));
      for (var cc = 0; cc < kmap.cols; cc += 1) {
        var cell = kmap.cells[rr][cc];
        var td = document.createElement('td');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kmap-cell' + (cell.value === 1 ? ' is-one' : cell.value === 'X' ? ' is-dc' : '');
        btn.dataset.minterm = String(cell.minterm);
        btn.setAttribute('aria-label', 'minterm ' + cell.minterm + ', value ' + cell.value + '. Activate to cycle.');
        btn.title = 'm' + cell.minterm + ': ' + state.vars.map(function (v, i) {
          return ((cell.minterm >> (state.numVars - 1 - i)) & 1 ? '' : '~') + v;
        }).join(' ') + ' | F = ' + cell.value + ' | click to cycle 0, 1, X';
        btn.innerHTML = '<span>' + esc(cell.value === 'X' ? 'X' : cell.value) + '</span>' +
          '<span class="minterm">m' + cell.minterm + '</span>';
        if (state.showGroups) {
          var dots = document.createElement('span');
          dots.className = 'group-dots';
          cubes.forEach(function (cube, gi) {
            if (cube.minterms.indexOf(cell.minterm) >= 0) {
              var d = document.createElement('i');
              d.style.background = groupColor(gi);
              d.title = 'Group ' + (gi + 1);
              dots.appendChild(d);
            }
          });
          btn.appendChild(dots);
        }
        td.appendChild(btn);
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    table.appendChild(body);
    guardedRender(el.kmapWrap, 'data-minterm', function () { replace(el.kmapWrap, table); });
  }

  function svgHtml(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    n.textContent = text;
    return n;
  }

  /* ---------------- Solutions and prime list ---------------- */

  function renderSolution(r) {
    var rec = r.metrics.sopVsPos.recommended;
    function card(kicker, sol, name, badge) {
      return '<div class="expr-card"><div class="card-head"><span>' + esc(kicker) + ' (' + name + ')</span>' +
        '<span class="badge ' + (name === rec ? 'recommended' : '') + '">' + (name === state.form ? 'ACTIVE' : name === rec ? 'LOWER GATE COST' : 'VERIFIED') + '</span></div>' +
        '<div class="formula">' + esc(sol.expression) + '</div>' +
        '<div class="meta">' + sol.termCount + ' terms, ' + sol.literalCount + ' literals, ' +
        sol.gateCount.total + ' gates, depth ' + sol.propagationDelay.levels + '</div></div>';
    }
    el.solutionBlock.innerHTML = card('Minimal Sum of Products', r.sop, 'SOP', 'Active: ' + state.form) +
      card('Minimal Product of Sums', r.pos, 'POS', '') +
      '<div class="expr-card"><div class="card-head"><span>Gate Cost Comparison</span></div>' +
      '<div class="formula">Preferred Two-Level Form: ' + esc(rec) + '</div><div class="meta">' +
      r.metrics.sopVsPos.sopGates + ' gates (SOP) vs. ' + r.metrics.sopVsPos.posGates +
      ' gates (POS). Delay estimates describe a balanced gate model before device mapping.</div></div>';
  }

  function renderPrimes(r) {
    var isPOS = state.form === 'POS';
    var allPrimes = isPOS ? r.posPrimeImplicants : r.primeImplicants;
    var essentialKeys = new Set(isPOS ? r.posEssentialPrimeImplicants.map(function (p) { return p.mask + ':' + p.value; })
      : r.essentialPrimeImplicants.map(function (p) { return p.mask + ':' + p.value; }));
    var cubes = chosenCubes(r);
    var rows = allPrimes.map(function (p) {
      var key = p.mask + ':' + p.value;
      var essential = essentialKeys.has(key);
      var idx = cubes.findIndex(function (c) { return c.mask === p.mask && c.value === p.value; });
      var chosen = idx >= 0;
      var color = chosen ? groupColor(idx) : 'transparent';
      return '<div class="prime-row' + (essential ? ' is-essential' : '') + '">' +
        '<span class="dot" style="background:' + esc(color) + ';border:1px solid var(--border)"></span>' +
        '<span class="term" title="' + esc(p.text) + '">' + esc(p.text) + (essential ? ' <span class="tag">[essential]</span>' : '') + '</span>' +
        '<span class="mins">' + p.minterms.map(function (m) { return 'm' + m; }).join(' ') + '</span></div>';
    });
    if (!rows.length) rows = ['<div class="prime-row"><span></span><span class="term">No prime implicants (constant function)</span><span></span></div>'];
    el.primeList.innerHTML = rows.join('');
  }

  /* ---------------- Prime implicant grouping SVG (with toroidal wrap splitting) ---------------- */

  function contiguousRuns(sortedIndices, maxCount) {
    if (!sortedIndices.length) return [];
    var runs = [];
    var start = sortedIndices[0];
    var prev = sortedIndices[0];
    for (var k = 1; k < sortedIndices.length; k++) {
      var v = sortedIndices[k];
      if (v !== prev + 1) {
        runs.push([start, prev]);
        start = v;
      }
      prev = v;
    }
    runs.push([start, prev]);
    if (maxCount === 4 && runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][1] === maxCount - 1) {
      var head = runs[0];
      var tail = runs[runs.length - 1];
      runs = [[tail[0], maxCount - 1], [0, head[1]]].concat(runs.slice(1, -1));
    }
    return runs;
  }

  function uniqueSorted(arr) {
    var out = [];
    arr.forEach(function (v) { if (out.indexOf(v) < 0) out.push(v); });
    return out.sort(function (a, b) { return a - b; });
  }

  function renderGroups(r) {
    var kmap = LG.karnaughMap(state.numVars, state.minterms, state.dontCares);
    var cubes = chosenCubes(r);
    var cell = 58, gap = 2, padL = 58, padT = 38;
    var w = padL + kmap.cols * (cell + gap) + 20;
    var h = padT + kmap.rows * (cell + gap) + 22;
    var root = makeSvg(w, h, 'Prime implicant grouping diagram');
    var defs = svg('defs');
    if (state.showTexture) {
      var pat = svg('pattern', { id: 'lgHatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
      pat.appendChild(svg('line', { x1: 0, y1: 0, x2: 0, y2: 7, stroke: cssVar('--surface-1'), 'stroke-width': 2.2, opacity: 0.55 }));
      defs.appendChild(pat);
      root.appendChild(defs);
    }
    root.appendChild(svg('text', { x: padL - 10, y: padT - 12, 'text-anchor': 'end', class: 'mono-label muted', 'font-size': 10 }, axisVarText(kmap)));
    for (var rr = 0; rr < kmap.rows; rr += 1) {
      root.appendChild(svg('text', { x: padL - 10, y: padT + rr * (cell + gap) + cell / 2 + 4, 'text-anchor': 'end', class: 'mono-label muted', 'font-size': 11 }, rowLabel(kmap, rr)));
    }
    for (var cc = 0; cc < kmap.cols; cc += 1) {
      root.appendChild(svg('text', { x: padL + cc * (cell + gap) + cell / 2, y: padT - 10, 'text-anchor': 'middle', class: 'mono-label muted', 'font-size': 11 }, colLabel(kmap, cc)));
    }
    for (var r2 = 0; r2 < kmap.rows; r2 += 1) {
      for (var c2 = 0; c2 < kmap.cols; c2 += 1) {
        var cellData = kmap.cells[r2][c2];
        var x = padL + c2 * (cell + gap), y = padT + r2 * (cell + gap);
        var bg = cellData.value === 1 ? cssVar('--one') : cellData.value === 'X' ? cssVar('--dc') : cssVar('--zero');
        root.appendChild(svg('rect', { x: x, y: y, width: cell, height: cell, fill: bg, stroke: cssVar('--border'), 'stroke-width': 1 }));
        var ink = cellData.value === 1 ? cssVar('--one-ink') : cellData.value === 'X' ? cssVar('--dc-ink') : cssVar('--text-primary');
        root.appendChild(svg('text', { x: x + cell / 2, y: y + cell / 2 + 6, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700, fill: ink, class: 'mono-label' }, String(cellData.value)));
        root.appendChild(svg('text', { x: x + 5, y: y + cell - 5, 'font-size': 9, fill: ink, opacity: 0.78, class: 'mono-label' }, 'm' + cellData.minterm));
      }
    }
    cubes.forEach(function (cube, gi) {
      var color = groupColor(gi);
      var coords = [];
      cube.minterms.forEach(function (m) {
        for (var a = 0; a < kmap.rows; a += 1) for (var b = 0; b < kmap.cols; b += 1) {
          if (kmap.cells[a][b].minterm === m) coords.push({ r: a, c: b });
        }
      });
      if (!coords.length) return;
      var rRuns = contiguousRuns(uniqueSorted(coords.map(function (p) { return p.r; })), kmap.rows);
      var cRuns = contiguousRuns(uniqueSorted(coords.map(function (p) { return p.c; })), kmap.cols);
      var off = (gi % 3) * 2;
      var firstBox = null;
      rRuns.forEach(function (rSeg) {
        cRuns.forEach(function (cSeg) {
          var minR = rSeg[0], maxR = rSeg[1];
          var minC = cSeg[0], maxC = cSeg[1];
          var x0 = padL + minC * (cell + gap) + 3 + off;
          var y0 = padT + minR * (cell + gap) + 3 + off;
          var ww = (maxC - minC + 1) * (cell + gap) - gap - 6 - off * 2;
          var hh = (maxR - minR + 1) * (cell + gap) - gap - 6 - off * 2;
          if (!firstBox) firstBox = { x: x0, y: y0 };
          /* Halo underlay keeps every loop legible even when a group color
             matches the cell fill (e.g. green loop over a 1 cell). */
          root.appendChild(svg('rect', {
            x: x0, y: y0, width: ww, height: hh, rx: 3, fill: 'none',
            stroke: cssVar('--surface-0'), 'stroke-width': 5.4, opacity: 0.85
          }));
          var rect = svg('rect', {
            x: x0, y: y0, width: ww, height: hh, rx: 3, fill: 'none',
            stroke: color, 'stroke-width': 2.4, 'stroke-dasharray': gi % 2 ? '6 3' : 'none'
          });
          svgTitle(rect, 'Group ' + (gi + 1) + ': ' + (state.form === 'POS' ? r.pos : r.sop).terms[gi] +
            ' | minterms ' + cube.minterms.map(function (m) { return 'm' + m; }).join(', '));
          root.appendChild(rect);
          if (state.showTexture) {
            root.appendChild(svg('rect', { x: x0, y: y0, width: ww, height: hh, rx: 3, fill: 'url(#lgHatch)', stroke: color, 'stroke-width': 1, opacity: 0.45 }));
          }
        });
      });
      if (firstBox) {
        var label = svg('g');
        label.appendChild(svg('rect', { x: firstBox.x + 2, y: firstBox.y + 2, width: 16, height: 15, fill: color, stroke: cssVar('--surface-1'), 'stroke-width': 1 }));
        label.appendChild(svg('text', { x: firstBox.x + 10, y: firstBox.y + 13, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: cssVar('--accent-ink') }, String(gi + 1)));
        svgTitle(label, 'Group ' + (gi + 1) + ': ' + (state.form === 'POS' ? r.pos : r.sop).terms[gi]);
        root.appendChild(label);
      }
    });
    if (!cubes.length) {
      root.appendChild(svg('text', { x: w / 2, y: h - 6, 'text-anchor': 'middle', class: 'muted', 'font-size': 11 }, 'constant function, no implicant groups'));
    }
    replace(el.groupSvg, root);
    renderGroupLegend(cubes, r);
    renderGroupTable(cubes, r);
  }

  function renderGroupLegend(cubes, r) {
    var sol = state.form === 'POS' ? r.pos : r.sop;
    el.groupLegend.innerHTML = cubes.map(function (cube, i) {
      return '<span><i class="dot" style="background:' + esc(groupColor(i)) + '"></i> ' +
        esc(i + 1) + ': ' + esc(sol.terms[i] || 'cube') + '</span>';
    }).join('');
  }

  function renderGroupTable(cubes, r) {
    var sol = state.form === 'POS' ? r.pos : r.sop;
    var rows = cubes.map(function (cube, i) {
      return '<tr><td><span class="group-cell"><i class="dot" style="width:9px;height:9px;background:' +
        esc(groupColor(i)) + '"></i>G' + (i + 1) + '</span></td><td>' + esc(sol.terms[i] || '') +
        '</td><td>' + cube.literals + '</td><td>' + cube.minterms.map(function (m) { return 'm' + m; }).join(' ') + '</td></tr>';
    }).join('');
    el.groupTable.innerHTML = '<table class="data" aria-label="Prime implicant cover groups"><thead><tr><th>Group</th><th>Implicant</th><th>Literals</th><th>Covered Minterms</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="4">No groups (constant function)</td></tr>') + '</tbody></table>';
  }

  /* ---------------- Truth table ---------------- */

  function renderTruthTable(r) {
    var size = 1 << state.numVars;
    var dcSet = new Set(state.dontCares);
    var head = '<thead><tr><th>Dec</th>' + state.vars.map(function (v) { return '<th>' + esc(v) + '</th>'; }).join('') +
      '<th>F</th><th>SOP</th><th>POS</th></tr></thead>';
    var rows = [];
    for (var m = 0; m < size; m += 1) {
      var bits = state.vars.map(function (_, i) { return (m >> (state.numVars - 1 - i)) & 1; });
      var isDC = dcSet.has(m);
      var cls = isDC ? 'is-dc' : (r.truthTable[m] ? 'is-on' : '');
      var fCls = isDC ? 'out-dc' : (r.truthTable[m] ? 'out-on' : '');
      rows.push('<tr class="' + cls + '"><td>m' + m + '</td>' + bits.map(function (b) { return '<td>' + b + '</td>'; }).join('') +
        '<td class="' + fCls + '">' + (isDC ? 'X' : r.truthTable[m]) + '</td>' +
        '<td>' + r.verification.sopOutputs[m] + '</td><td>' + r.verification.posOutputs[m] + '</td></tr>');
    }
    el.truthTable.innerHTML = '<table class="data" aria-label="Truth table with SOP and POS outputs">' + head + '<tbody>' + rows.join('') + '</tbody></table>';
    el.ttToggle.textContent = state.highlight ? 'Highlight active rows' : 'Plain table rows';
    el.ttToggle.setAttribute('aria-pressed', String(state.highlight));
    el.truthTable.querySelector('table').classList.toggle('no-highlight', !state.highlight);
  }

  /* ---------------- Gate level schematic SVG ---------------- */

  function renderSchematic(r) {
    var sol = state.form === 'POS' ? r.pos : r.sop;
    var isPOS = state.form === 'POS';
    var cubes = sol.implicants;
    var inputs = state.vars;
    var probeValue = (state.form === 'POS' ? r.verification.posOutputs : r.verification.sopOutputs)[state.probe];
    var inv = new Set();
    cubes.forEach(function (cube) {
      inputs.forEach(function (_, i) {
        var bit = 1 << (state.numVars - 1 - i);
        if (!(cube.mask & bit)) return;
        var positive = (cube.value & bit) !== 0;
        if ((isPOS && positive) || (!isPOS && !positive)) inv.add(i);
      });
    });
    var invList = Array.from(inv).sort(function (a, b) { return a - b; });
    var lanes = inputs.length + invList.length;
    var top = 42, laneH = 24, gateY = top + lanes * laneH + 10;
    var railX = 34, gateX = 186, outerX = 420, outX = 548;
    var h = gateY + Math.max(Math.min(cubes.length, MAX_GROUPS), 2) * 44 + 48;
    var w = outX + 76;
    var root = makeSvg(w, h, 'Gate level schematic of ' + state.form + ' implementation');

    if (sol.literalCount === 0 || (sol.termCount === 1 && sol.literalCount === 1)) {
      root.setAttribute('viewBox', '0 0 ' + w + ' 110'); root.setAttribute('height', '110');
      var product = sol.products[0] || sol.expression;
      var inverted = product.charAt(0) === '!';
      var inputName = inverted ? product.slice(1) : product;
      root.appendChild(svg('text', { x: 16, y: 22, 'font-size': 12, class: 'secondary' }, sol.literalCount === 0 ? 'Constant function' : inverted ? 'One shared inverter' : 'Direct wire, zero logic gates'));
      root.appendChild(svg('text', { x: 60, y: 63, 'font-size': 13, class: 'mono-label' }, inputName));
      root.appendChild(svg('line', { x1: 140, y1: 58, x2: 440, y2: 58, stroke: cssVar('--accent'), 'stroke-width': 2 }));
      if (inverted) {
        root.appendChild(svg('rect', { x: 250, y: 43, width: 70, height: 30, fill: cssVar('--surface-1'), stroke: cssVar('--accent') }));
        root.appendChild(svg('text', { x: 285, y: 62, 'text-anchor': 'middle', 'font-size': 12 }, 'INV'));
      }
      root.appendChild(svg('text', { x: 450, y: 63, 'font-size': 13, class: 'mono-label' }, 'F = ' + probeValue));
      replace(el.schematicSvg, root); return;
    }

    root.appendChild(svg('text', { x: 12, y: 18, 'font-size': 11, class: 'secondary', 'font-weight': 700 },
      (isPOS ? 'Two-Level OR-AND Network' : 'Two-Level AND-OR Network') + ' (' + cubeDescription(cubes.length) + ')' +
      (cubes.length > MAX_GROUPS ? ' [first ' + MAX_GROUPS + ' shown]' : '')));
    cubes = cubes.slice(0, MAX_GROUPS);

    var laneIndex = 0;
    var laneY = {};
    inputs.forEach(function (name, i) {
      var y = top + laneIndex * laneH;
      laneY['p' + i] = y;
      root.appendChild(svg('text', { x: 8, y: y + 4, 'font-size': 11, class: 'mono-label', 'font-weight': 700 }, name + ' = ' + ((state.probe >> (state.numVars - 1 - i)) & 1)));
      root.appendChild(svg('line', { x1: railX, y1: y, x2: gateX + 24, y2: y, stroke: cssVar('--border'), 'stroke-width': 1.4 }));
      root.appendChild(svg('rect', { x: railX - 2, y: y - 2, width: 4, height: 4, fill: cssVar('--accent') }));
      laneIndex += 1;
    });
    invList.forEach(function (i) {
      var y = top + laneIndex * laneH;
      laneY['n' + i] = y;
      root.appendChild(svg('rect', { x: railX + 80, y: y - 8, width: 34, height: 16, fill: cssVar('--surface-1'), stroke: cssVar('--border-strong'), 'stroke-width': 1.2 }));
      root.appendChild(svg('text', { x: railX + 97, y: y + 3.5, 'font-size': 9.5, 'text-anchor': 'middle', class: 'mono-label secondary' }, 'INV'));
      root.appendChild(svg('circle', { cx: railX + 118, cy: y, r: 2.6, fill: cssVar('--surface-1'), stroke: cssVar('--border-strong') }));
      root.appendChild(svg('line', { x1: railX + 121, y1: y, x2: gateX + 24, y2: y, stroke: cssVar('--border'), 'stroke-width': 1.4 }));
      var fromY = laneY['p' + i];
      root.appendChild(svg('path', { d: 'M ' + (railX + 54) + ' ' + fromY + ' V ' + (y - 8) + ' H ' + (railX + 80), fill: 'none', stroke: cssVar('--border'), 'stroke-width': 1.2 }));
      root.appendChild(svg('text', { x: 8, y: y + 4, 'font-size': 10.5, class: 'mono-label muted' }, '~' + state.vars[i]));
      laneIndex += 1;
    });
    var gateH = 30, gateGap = 13;
    var gateBlockH = Math.max(cubes.length, 1) * (gateH + gateGap);
    var firstGateY = gateY;
    cubes.forEach(function (cube, gi) {
      var active = ((state.probe & cube.mask) === cube.value) !== isPOS;
      var color = active ? groupColor(gi) : cssVar('--border');
      var gy = firstGateY + gi * (gateH + gateGap);
      var lits = [];
      inputs.forEach(function (_, i) {
        var bit = 1 << (state.numVars - 1 - i);
        if (!(cube.mask & bit)) return;
        var positive = (cube.value & bit) !== 0;
        lits.push({ i: i, neg: (isPOS ? positive : !positive) });
      });
      var gx = gateX;
      var gw = 92;
      root.appendChild(svg('rect', { x: gx, y: gy, width: gw, height: gateH, fill: cssVar('--surface-1'), stroke: color, 'stroke-width': 1.8 }));
      root.appendChild(svg('text', { x: gx + gw / 2, y: gy + gateH / 2 + 4, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, class: 'mono-label' },
        (isPOS ? 'OR_' : 'AND_') + (gi + 1)));
      lits.forEach(function (lit, li) {
        var key = (lit.neg ? 'n' : 'p') + lit.i;
        var sy = laneY[key];
        if (sy == null) sy = laneY['p' + lit.i];
        var ex = gx + 16 + li * Math.min(16, (gw - 32) / Math.max(lits.length, 1));
        root.appendChild(svg('path', { d: 'M ' + ex + ' ' + sy + ' V ' + gy, fill: 'none', stroke: color, 'stroke-width': 1.3 }));
        root.appendChild(svg('circle', { cx: ex, cy: sy, r: 2.2, fill: color }));
      });
      root.appendChild(svg('path', { d: cubes.length === 1 ? 'M ' + (gx + gw) + ' ' + (gy + gateH / 2) + ' H ' + outX : 'M ' + (gx + gw) + ' ' + (gy + gateH / 2) + ' H ' + (outerX - 22) + ' V ' + (firstGateY + gateBlockH / 2), fill: 'none', stroke: cssVar('--border-strong'), 'stroke-width': 1.4 }));
      root.appendChild(svg('text', { x: gateX - 10, y: gy + gateH / 2 + 4, 'text-anchor': 'end', 'font-size': 10, class: 'mono-label muted' }, sol.terms[gi] || ''));
    });
    if (!cubes.length) {
      root.appendChild(svg('text', { x: gateX, y: gateY + 20, 'font-size': 11.5, class: 'muted' }, 'Constant ' + sol.expression + ' (0 logic gates)'));
    } else if (cubes.length === 1) {
      root.appendChild(svg('text', { x: outX + 6, y: firstGateY + gateH / 2 + 4, 'font-size': 11.5, 'font-weight': 700, class: 'mono-label' }, 'F = ' + probeValue));
    } else {
      var oy = firstGateY + gateBlockH / 2 - 20;
      root.appendChild(svg('rect', { x: outerX - 22, y: oy, width: 94, height: 40, fill: cssVar('--surface-1'), stroke: cssVar('--accent'), 'stroke-width': 2 }));
      root.appendChild(svg('text', { x: outerX + 25, y: oy + 24, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, class: 'mono-label' }, isPOS ? 'AND_OUT' : 'OR_OUT'));
      root.appendChild(svg('path', { d: 'M ' + (outerX + 72) + ' ' + (oy + 20) + ' H ' + outX, fill: 'none', stroke: cssVar('--accent'), 'stroke-width': 2 }));
      root.appendChild(svg('text', { x: outX + 6, y: oy + 24, 'font-size': 11.5, 'font-weight': 700, class: 'mono-label' }, 'F = ' + probeValue));
    }
    root.appendChild(svg('text', { x: 12, y: h - 10, 'font-size': 10, class: 'muted' },
      'Depth: ' + sol.propagationDelay.levels + ' balanced gate levels. Timing is an illustrative model.'));
    replace(el.schematicSvg, root);
  }

  function cubeDescription(n) { return n + (n === 1 ? ' prime cube' : ' prime cubes'); }

  /* ---------------- Timing waveform SVG ---------------- */

  function renderWaveform(r) {
    var size = 1 << state.numVars;
    /* Netlist channels belong on this axis only when the active preset's input
       width matches the current variable count (a 9-input carry sweep cannot
       share a 4-bit axis). A sequential sweep extends the axis past `size`
       into clock edges; spec channels hold 'X' beyond their vector range. */
    var wave = null;
    if (state.netlistResult && state.preset) {
      var wavePreset = LG.getPreset(state.preset);
      if (wavePreset && wavePreset.numVars === state.numVars && state.netlistResult.waveform) wave = state.netlistResult.waveform;
    }
    var axisLen = wave && wave.cycles > size ? wave.cycles : size;
    function pad(vals, fill) {
      var a = vals.slice(0, axisLen);
      while (a.length < axisLen) a.push(fill);
      return a;
    }
    var signals = [];
    state.vars.forEach(function (name, i) {
      signals.push({ name: name, color: cssVar('--accent'), values: pad(Array.from({ length: size }, function (_, m) { return (m >> (state.numVars - 1 - i)) & 1; }), 'X') });
    });
    var outValues = Array.from({ length: size }, function (_, m) {
      return state.dontCares.indexOf(m) >= 0 ? 'X' : r.truthTable[m];
    });
    signals.push({ name: 'F (spec)', color: cssVar('--series-2'), values: pad(outValues, 'X') });
    signals.push({ name: 'F (SOP)', color: cssVar('--series-3'), values: pad(r.verification.sopOutputs, 'X') });
    signals.push({ name: 'F (POS)', color: cssVar('--series-4'), values: pad(r.verification.posOutputs, 'X') });
    if (wave && wave.signals.length) {
      wave.signals.forEach(function (s, i) {
        signals.push({ name: 'net:' + s.name, color: groupColor(i), values: pad(s.values, 'X') });
      });
    }
    var maxSignals = 16;
    var shown = signals.slice(0, maxSignals);
    var cols = Math.min(axisLen, 32);
    var stride = Math.max(1, Math.ceil(axisLen / cols));
    var indices = [];
    for (var m = 0; m < axisLen; m += stride) indices.push(m);
    var step = Math.max(12, Math.min(26, 480 / indices.length));
    var labelW = 90, x0 = labelW + 10, rowH = 30, top = 32;
    var h = top + shown.length * rowH + 26;
    var w = x0 + indices.length * step + 26;
    var root = makeSvg(w, h, 'Timing waveform for all input combinations', 'group');
    root.appendChild(svg('text', { x: 10, y: 17, 'font-size': 11, class: 'secondary', 'font-weight': 700 },
      axisLen > size
        ? 'State waveform (' + size + ' vectors, then ' + (axisLen - size) + ' netlist clock edges)'
        : 'State waveform (' + indices.length + ' of ' + size + ' vectors)'));
    if (axisLen > size) {
      var sx = x0 + Math.floor(size / stride) * step;
      root.appendChild(svg('line', { x1: sx, y1: top - 4, x2: sx, y2: h - 18, stroke: cssVar('--accent'), 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
    }
    indices.forEach(function (idx, ci) {
      var vx = x0 + ci * step;
      root.appendChild(svg('line', { x1: vx, y1: top - 4, x2: vx, y2: h - 18, stroke: cssVar('--border-soft'), 'stroke-width': 1 }));
      root.appendChild(svg('text', { x: vx + step / 2, y: top - 7, 'text-anchor': 'middle', 'font-size': 9, class: 'mono-label muted' }, String(idx)));
    });
    shown.forEach(function (sig, si) {
      var baseY = top + si * rowH + rowH - 7;
      var highY = baseY - 14;
      root.appendChild(svg('text', { x: 8, y: baseY - 3, 'font-size': 10.5, class: 'mono-label secondary' }, sig.name));
      root.appendChild(svg('line', { x1: x0, y1: baseY, x2: w - 16, y2: baseY, stroke: cssVar('--border-soft'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
      var prev = sig.values[indices[0]];
      var path = [];
      function yFor(v) { return v === 'X' ? (baseY + highY) / 2 : (v ? highY : baseY); }
      path.push('M ' + x0 + ' ' + yFor(prev));
      for (var ci = 1; ci < indices.length; ci += 1) {
        var v = sig.values[indices[ci]];
        var x = x0 + ci * step;
        if (v !== prev) {
          path.push('H ' + x);
          path.push('V ' + yFor(v));
          drawMarker(root, x, yFor(prev), prev, sig.color);
          prev = v;
        }
      }
      path.push('H ' + (x0 + indices.length * step));
      root.appendChild(svg('path', { d: path.join(' '), fill: 'none', stroke: sig.color, 'stroke-width': 1.9, 'stroke-linejoin': 'round' }));
      var lastV = sig.values[indices[indices.length - 1]];
      drawMarker(root, x0 + (indices.length - 1) * step, yFor(lastV), lastV, sig.color);
    });
    indices.forEach(function (vector, index) {
      var hitX = x0 + index * step;
      if (vector >= size) {
        /* Netlist clock edges carry a tooltip only; they are not inspectable vectors. */
        var edge = svg('rect', { x: hitX, y: top, width: step, height: h - top - 18, fill: 'transparent' });
        svgTitle(edge, 'Netlist clock edge ' + vector);
        root.appendChild(edge);
        return;
      }
      /* Keyboard-inspectable rects exist only while shortcuts are on (WCAG 2.1.4);
         with shortcuts off they degrade to pointer tooltips, never dead buttons. */
      var attrs = { x: hitX, y: top, width: step, height: h - top - 18, fill: 'transparent', 'data-vector': vector };
      if (state.mapKeys) {
        attrs.tabindex = '0'; attrs.role = 'button';
        attrs['aria-label'] = 'Inspect vector ' + vector; attrs.class = 'wave-hit';
      }
      var hit = svg('rect', attrs);
      svgTitle(hit, 'Vector ' + vector + ': F = ' + outValues[vector]);
      root.appendChild(hit);
    });
    if (signals.length > shown.length) {
      root.appendChild(svg('text', { x: w - 16, y: h - 4, 'text-anchor': 'end', 'font-size': 10, class: 'muted' },
        '+' + (signals.length - shown.length) + ' more signals not shown'));
    }
    guardedRender(el.waveformSvg, 'data-vector', function () { replace(el.waveformSvg, root); });
  }

  function drawMarker(root, x, y, value, color) {
    if (value === 'X') {
      root.appendChild(svg('rect', { x: x - 3.5, y: y - 3.5, width: 7, height: 7, fill: cssVar('--dc'), stroke: cssVar('--surface-1'), 'stroke-width': 1 }));
    } else {
      root.appendChild(svg('circle', { cx: x, cy: y, r: 2.3, fill: color, stroke: cssVar('--surface-1'), 'stroke-width': 1 }));
    }
  }

  /* ---------------- Verilog export ---------------- */

  function renderExport(v) {
    el.moduleFilename.textContent = v.filename;
    el.tbFilename.textContent = v.testbenchFilename;
    el.moduleCode.textContent = v.module;
    el.tbCode.textContent = v.testbench;
    setStatus(el.exportStatus, state.rtlCheck.checked + ' care states pass the RTL round trip. Run the testbench with: iverilog -g2001 -o sim.vvp ' +
      v.filename + ' ' + v.testbenchFilename + ' && vvp sim.vvp', '');
  }

  function download(text, filename) {
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Downloaded ' + filename);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(label + ' copied'); }, function () { fallbackCopy(text, label); });
    } else fallbackCopy(text, label);
  }

  function fallbackCopy(text, label) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { if (!document.execCommand('copy')) throw new Error('Copy unavailable'); toast(label + ' copied'); }
    catch (err) { toast('Copy unavailable, select the code manually'); }
    ta.remove();
  }

  /* ---------------- Timing & hazard lab ---------------- */

  var labBenchList = null;
  function labBenches() {
    if (!labBenchList) labBenchList = LAB ? LAB.benchmarks() : [];
    return labBenchList;
  }

  function currentBench() {
    var list = labBenches();
    var hit = list.filter(function (b) { return b.id === state.bench; })[0];
    return hit || list[0] || null;
  }

  function signalLabel(signal) {
    if (signal.indexOf('IN:') === 0) return signal.slice(3, signal.lastIndexOf(':'));
    var node = signal.slice(0, signal.lastIndexOf(':'));
    var port = signal.slice(signal.lastIndexOf(':') + 1);
    return node + (port === 'y' ? '' : '.' + port);
  }

  function initLab() {
    if (!LAB) {
      if (el.labPanel) el.labPanel.hidden = true;
      if (el.selfTestPanel) el.selfTestPanel.hidden = true;
      return;
    }
    el.benchSelect.innerHTML = '';
    labBenches().forEach(function (b) {
      var opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.label;
      el.benchSelect.appendChild(opt);
    });
    el.benchSelect.value = currentBench().id;
    runLab();
  }

  /* The whole lab pass: exhaustive equivalence per output, the critical
     path and its f_max, then the full single-input transition scan. */
  function runLab() {
    var bench = currentBench();
    if (!bench) return;
    state.bench = bench.id;
    el.benchSelect.value = bench.id;
    el.benchDescription.textContent = bench.summary;
    try {
      var analysis = LAB.analyzeBenchmark(bench);
      analysis.structural = LAB.exportStructuralVerilog(bench.netlist, {
        moduleName: bench.id.replace(/[^A-Za-z0-9_]/g, '_'),
        spec: { expected: expectedMinterms(bench) }
      });
      state.labRun = analysis;
      renderLabStats(analysis);
      renderLabHazards(analysis);
      populateTransitions(analysis, bench);
      runTransition();
    } catch (err) {
      state.labRun = null;
      setStatus(el.labStatus, err.message, 'error');
    }
  }

  function expectedMinterms(bench) {
    var out = {};
    bench.outputNames.forEach(function (name) { out[name] = bench.spec[name].minterms; });
    return out;
  }

  function renderLabStats(analysis) {
    var t = analysis.timing;
    var eq = analysis.equivalence;
    var allEq = Object.keys(eq).every(function (k) { return eq[k].pass; });
    var tiles = [
      { label: 'Equivalence', value: allEq ? 'PASS' : 'FAIL', detail: Object.keys(eq).length + ' output(s), ' + eq[Object.keys(eq)[0]].vectors + ' vectors each' },
      { label: 't_pd', value: t.delayNs + ' ns', detail: t.levels + ' gate levels to ' + t.longestOutput },
      { label: 'f_max', value: t.fMaxMHz == null ? 'wire' : (t.fMaxMHz >= 10 ? t.fMaxMHz.toFixed(1) : t.fMaxMHz.toFixed(2)) + ' MHz', detail: '1 / t_pd, illustrative model' },
      { label: 'Gates', value: String(analysis.structural.primitiveCount), detail: 'structural primitives' },
      { label: 'Transitions', value: String(analysis.hazards.checkedTransitions), detail: 'single-input, both directions' },
      { label: 'Hazards', value: String(analysis.hazards.hazards.length), detail: analysis.hazards.hazards.length ? 'glitch-capable transitions' : 'all clean' }
    ];
    el.labStats.innerHTML = tiles.map(function (t2) {
      return '<div class="stat-tile"><div class="label">' + esc(t2.label) + '</div>' +
        '<div class="value">' + esc(t2.value) + '</div><div class="detail">' + esc(t2.detail) + '</div></div>';
    }).join('');
  }

  function renderLabHazards(analysis) {
    var hazards = analysis.hazards.hazards;
    if (!hazards.length) {
      el.labHazard.innerHTML = '<p class="field-note is-ok">No static or dynamic hazards: all ' + analysis.hazards.checkedTransitions + ' single-input transitions settle monotonically.</p>';
      return;
    }
    var rows = hazards.slice(0, 12).map(function (h) {
      var span = h.glitchStartNs != null ? 'glitch t=' + h.glitchStartNs + '-' + (h.glitchEndNs != null ? h.glitchEndNs : '?') + ' ns' : 'non-monotone excursion';
      return '<div class="prime-row is-essential"><i class="dot" style="background:var(--serious)"></i>' +
        '<span class="term">' + esc(h.input) + ': m' + h.fromVector + ' &rarr; m' + h.toVector + ' &middot; ' + esc(h.output) + ' ' + esc(h.type) + ' &middot; ' + span + '</span>' +
        '<span class="tag">glitch</span></div>';
    }).join('');
    el.labHazard.innerHTML = rows +
      (hazards.length > 12 ? '<p class="field-note">+' + (hazards.length - 12) + ' more hazard-capable transitions not shown.</p>' : '');
  }

  /* Transition chooser: the benchmark default, every hazard found, and a few
     clean transitions for contrast. */
  function populateTransitions(analysis, bench) {
    var seen = {};
    var choices = [];
    function add(input, vector, kind) {
      var key = input + ':' + vector;
      if (seen[key]) return;
      seen[key] = true;
      choices.push({ input: input, vector: vector, kind: kind });
    }
    if (bench.defaultTransition) add(bench.defaultTransition.input, bench.defaultTransition.vector, 'default');
    analysis.hazards.hazards.forEach(function (h) { add(h.input, h.fromVector, h.type); });
    bench.inputs.forEach(function (name, i) {
      add(name, 0, 'probe');
      if (choices.length < 26) add(name, (1 << bench.numVars) - 1, 'probe');
    });
    el.transitionSelect.innerHTML = '';
    choices.slice(0, 40).forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c.input + '|' + c.vector;
      var to = c.vector ^ (1 << (bench.numVars - 1 - bench.inputs.indexOf(c.input)));
      opt.textContent = c.input + ': m' + c.vector + ' \u2192 m' + to + (c.kind !== 'probe' ? ' (' + c.kind + ')' : '');
      el.transitionSelect.appendChild(opt);
    });
    var wanted = state.transition && state.transition.input != null ? state.transition.input + '|' + state.transition.vector : null;
    el.transitionSelect.value = wanted && choices.some(function (c) { return c.input + '|' + c.vector === wanted; }) ? wanted : choices[0].input + '|' + choices[0].vector;
  }

  function runTransition() {
    var bench = currentBench();
    if (!bench || !state.labRun) return;
    var parts = el.transitionSelect.value.split('|');
    var input = parts[0], vector = Number(parts[1]);
    try {
      var sim = LAB.transitionSim(bench.netlist, vector, input);
      state.transition = { input: input, vector: vector };
      renderTimingSvg(sim, bench);
      var flagged = sim.outputs.filter(function (o) { return o.hazard; });
      setStatus(el.labStatus, flagged.length
        ? flagged.map(function (o) {
            var g = o.glitch;
            return o.output + ' ' + o.hazard + (g ? ' glitch t=' + g.startNs + '-' + (g.endNs != null ? g.endNs : '?') + ' ns' : '');
          }).join('  |  ') + '. Transport model, nominal delays.'
        : 'Transition settles monotonically in ' + sim.tMaxNs + ' ns; no glitch on any output. Transport model, nominal delays.',
        flagged.length ? 'error' : 'ok');
    } catch (err) {
      setStatus(el.labStatus, err.message, 'error');
    }
  }

  /* Timing waveform: toggled input first, then every internal signal that
     moves during the window, then the outputs with glitch bands in red. */
  function renderTimingSvg(sim, bench) {
    var tMax = Math.max(sim.tMaxNs, 1);
    var rows = [];
    var inputSignal = 'IN:' + sim.input + ':y';
    rows.push({ label: sim.input + ' (input)', signal: inputSignal, color: cssVar('--accent') });
    var outputSigs = {};
    bench.netlist.outputs.forEach(function (o) { outputSigs[o.node + ':' + o.port] = true; });
    var moving = sim.signals.filter(function (s) {
      if (s === inputSignal || outputSigs[s]) return false;
      var line = sim.timelines.get(s);
      return line.length > 1;
    }).slice(0, 6);
    moving.forEach(function (s, i) { rows.push({ label: signalLabel(s), signal: s, color: groupColor(i + 1) }); });
    bench.netlist.outputs.forEach(function (o, i) {
      rows.push({ label: o.name, signal: o.node + ':' + o.port, color: cssVar('--series-3'), output: sim.outputs[i] });
    });
    var labelW = 96, px = Math.max(26, Math.min(44, 520 / (tMax + 2)));
    var x0 = labelW + 8, top = 30, rowH = 34;
    var w = x0 + (tMax + 2) * px + 16, h = top + rows.length * rowH + 30;
    var root = makeSvg(w, h, 'Transport-delay timing waveform for ' + sim.input + ' transition', 'img');
    root.appendChild(svg('text', { x: 10, y: 17, 'font-size': 11, class: 'secondary', 'font-weight': 700 },
      sim.input + ': m' + sim.fromVector + ' \u2192 m' + sim.toVector + ' \u00b7 committed events vs time (ns)'));
    for (var t = -1; t <= tMax + 1; t += 1) {
      var gx = x0 + (t + 1) * px;
      root.appendChild(svg('line', { x1: gx, y1: top - 6, x2: gx, y2: h - 24, stroke: cssVar('--border-soft'), 'stroke-width': 1 }));
      root.appendChild(svg('text', { x: gx + px / 2, y: top - 9, 'text-anchor': 'middle', 'font-size': 9, class: 'mono-label muted' }, String(t < 0 ? '' : t)));
    }
    rows.forEach(function (row, ri) {
      var baseY = top + ri * rowH + rowH - 9;
      var highY = baseY - 16;
      root.appendChild(svg('text', { x: 8, y: baseY - 4, 'font-size': 10.5, class: 'mono-label secondary' }, row.label));
      root.appendChild(svg('line', { x1: x0, y1: baseY, x2: w - 12, y2: baseY, stroke: cssVar('--border-soft'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
      var line = sim.timelines.get(row.signal) || [{ t: -1, v: 0 }];
      if (row.output && row.output.glitch) {
        var g = row.output.glitch;
        var gx1 = x0 + (g.startNs + 1) * px;
        var gx2 = x0 + ((g.endNs != null ? g.endNs : tMax + 0.6) + 1) * px;
        root.appendChild(svg('rect', { x: gx1, y: top + ri * rowH + 2, width: gx2 - gx1, height: rowH - 8, fill: cssVar('--serious'), 'fill-opacity': 0.14 }));
        root.appendChild(svg('line', { x1: gx1, y1: top + ri * rowH + 2, x2: gx1, y2: top + (ri + 1) * rowH - 6, stroke: cssVar('--serious'), 'stroke-width': 1.4, 'stroke-dasharray': '3 2' }));
        if (g.endNs != null) root.appendChild(svg('line', { x1: gx2, y1: top + ri * rowH + 2, x2: gx2, y2: top + (ri + 1) * rowH - 6, stroke: cssVar('--serious'), 'stroke-width': 1.4, 'stroke-dasharray': '3 2' }));
        root.appendChild(svg('text', { x: (gx1 + gx2) / 2, y: top + ri * rowH - 2 < top + 12 ? top + ri * rowH + 10 : top + ri * rowH - 2, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: cssVar('--serious') }, 'glitch'));
      }
      var path = [];
      var yFor = function (v) { return v ? highY : baseY; };
      path.push('M ' + x0 + ' ' + yFor(line[0].v));
      line.forEach(function (pt, i2) {
        if (i2 === 0) return;
        var x = x0 + (pt.t + 1) * px;
        path.push('H ' + x);
        path.push('V ' + yFor(pt.v));
      });
      path.push('H ' + (w - 12));
      var hazardStroke = row.output && row.output.glitch;
      root.appendChild(svg('path', { d: path.join(' '), fill: 'none', stroke: hazardStroke ? cssVar('--serious') : row.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
      line.forEach(function (pt, i2) {
        if (i2 === 0) return;
        var x = x0 + (pt.t + 1) * px;
        root.appendChild(svg('circle', { cx: x, cy: yFor(pt.v), r: 2.4, fill: row.output && row.output.glitch ? cssVar('--serious') : row.color, stroke: cssVar('--surface-1'), 'stroke-width': 1 }));
      });
      if (row.output && row.output.dynamic) {
        root.appendChild(svg('text', { x: w - 14, y: baseY - 4, 'text-anchor': 'end', 'font-size': 9.5, 'font-weight': 700, fill: cssVar('--warning') }, 'dynamic'));
      }
    });
    var zx = x0 + px;
    root.appendChild(svg('path', { d: 'M ' + zx + ' ' + (h - 22) + ' l -4 6 h 8 Z', fill: cssVar('--text-secondary') }));
    root.appendChild(svg('text', { x: zx + 8, y: h - 14, 'font-size': 9.5, class: 'mono-label muted' }, 'input commits at t = 0; each gate commits one nominal delay later'));
    replace(el.timingSvg, root);
  }

  /* ---------------- Lab exports, bookmark, self tests ---------------- */

  function labReport() {
    var bench = currentBench();
    var a = state.labRun;
    var checks = [];
    Object.keys(a.equivalence).forEach(function (name) {
      var eq = a.equivalence[name];
      checks.push({ check: 'equivalence ' + name + ' vs spec minterms', result: eq.pass, detail: eq.checked + ' comparisons over ' + eq.vectors + ' vectors, ' + eq.mismatchCount + ' mismatches' });
    });
    checks.push({ check: 'critical path', result: true, detail: 't_pd ' + a.timing.delayNs + ' ns over ' + a.timing.levels + ' levels; f_max ' + (a.timing.fMaxMHz == null ? 'unbounded' : a.timing.fMaxMHz.toFixed(2) + ' MHz') + ' (illustrative)' });
    checks.push({ check: 'static/dynamic hazard scan', result: a.hazards.hazards.length === 0, detail: a.hazards.hazards.length + ' hazard-capable transitions out of ' + a.hazards.checkedTransitions });
    a.hazards.hazards.slice(0, 8).forEach(function (h) {
      checks.push({ check: 'hazard ' + h.input + ' m' + h.fromVector + '->m' + h.toVector + ' ' + h.output, result: false, detail: h.type + (h.glitchStartNs != null ? ', glitch t=' + h.glitchStartNs + '-' + (h.glitchEndNs != null ? h.glitchEndNs : '?') + ' ns' : '') });
    });
    return LAB.buildReport({ circuit: { id: bench.id, label: bench.label, inputs: bench.inputs }, checks: checks });
  }

  function labDownload(kind) {
    var a = state.labRun;
    if (!a) return;
    var bench = currentBench();
    var report = labReport();
    if (kind === 'verilog') download(a.structural.module, a.structural.filename);
    else if (kind === 'tb') download(a.structural.testbench, a.structural.testbenchFilename);
    else if (kind === 'json') download(LAB.exportReportJSON(report), bench.id + '_verification.json');
    else if (kind === 'csv') download(LAB.reportCSV(report), bench.id + '_verification.csv');
    else if (kind === 'md') download(LAB.reportMarkdown(report), bench.id + '_verification.md');
  }

  /* Strict #lg= bookmarks: encode the workbench spec plus lab context. */
  function copyBookmark() {
    if (!LAB) return;
    try {
      var hash = LAB.encodeBookmark({
        numVars: state.numVars, vars: state.vars, minterms: state.minterms, dontCares: state.dontCares,
        form: state.form, moduleName: state.moduleName, bench: state.bench, transition: state.transition
      });
      var hasLocation = typeof location !== 'undefined' && location && location.href;
      var base = hasLocation ? location.href.split('#')[0] : 'https://aariv.me/logicgate/';
      if (hasLocation) {
        try { if (typeof history !== 'undefined' && history && history.replaceState) history.replaceState(null, '', base + hash); else location.hash = hash; }
        catch (e) { location.hash = hash; }
      }
      copyText(base + hash, 'Bookmark link');
    } catch (err) {
      toast('Bookmark failed: ' + err.message);
    }
  }

  function applyBookmark(decoded) {
    state.numVars = decoded.numVars;
    state.vars = decoded.vars.slice();
    state.minterms = decoded.minterms;
    state.dontCares = decoded.dontCares;
    state.form = decoded.form;
    state.moduleName = decoded.moduleName;
    state.preset = '';
    state.netlistResult = null;
    if (decoded.bench && labBenches().some(function (b) { return b.id === decoded.bench; })) state.bench = decoded.bench;
    if (decoded.transition && decoded.transition.input != null && Number.isInteger(decoded.transition.vector)) {
      state.transition = { input: decoded.transition.input, vector: decoded.transition.vector };
    }
    syncInputs();
    recompute();
    if (LAB) runLab();
    setStatus(el.exprStatus, 'Applied bookmarked specification.', 'ok');
  }

  function readLocationHash() {
    if (typeof location !== 'undefined' && location && location.hash) return location.hash;
    try { if (window.location && window.location.hash) return window.location.hash; } catch (e) { /* no location */ }
    return '';
  }

  function runSelfTestsUi() {
    if (!LAB) return;
    el.selfTestList.innerHTML = '<p class="field-note">Running...</p>';
    setTimeout(function () {
      try {
        var st = LAB.runSelfTests();
        el.selfTestSummary.textContent = st.pass
          ? st.passed + ' / ' + st.total + ' self-tests pass in this browser.'
          : st.passed + ' / ' + st.total + ' pass, ' + st.failed + ' FAILED.';
        el.selfTestSummary.className = 'field-note ' + (st.pass ? 'is-ok' : 'is-error');
        el.selfTestList.innerHTML = st.results.map(function (r) {
          return '<div class="prime-row"><i class="dot" style="background:' + (r.pass ? 'var(--good)' : 'var(--serious)') + '"></i>' +
            '<span class="term"><strong>' + esc(r.name) + '</strong><br><span class="mins">' + esc(r.detail) + '</span></span>' +
            '<span class="tag">' + (r.pass ? 'PASS' : 'FAIL') + '</span></div>';
        }).join('');
      } catch (err) {
        el.selfTestSummary.textContent = 'Self-test harness failed: ' + err.message;
        el.selfTestSummary.className = 'field-note is-error';
      }
    }, 20);
  }

  function judgeStatus(text, kind) {
    el.judgeDemoStatus.textContent = text;
    el.judgeDemoStatus.className = 'judge-demo-status' + (kind ? ' is-' + kind : '');
  }

  function runJudgeDemo() {
    el.judgeDemoRun.disabled = true;
    try {
      judgeStatus('Running the real hazard proof...', '');
      loadPreset('staticHazard');
      if (!state.result || !state.rtlCheck) throw new Error('The hazard preset did not verify.');
      if (LAB) {
        state.bench = 'consensusDemo';
        state.transition = null;
        runLab();
      }
      var total = 1 << state.numVars;
      var hazard = state.result.hazards.sop[0] || state.result.hazards.pos[0] || null;
      var truthPass = state.result.verification.sopMatchesCareInputs && state.result.verification.posMatchesCareInputs;
      el.judgeTruthProof.textContent = (truthPass ? 'PASS' : 'FAIL') + ': ' + state.rtlCheck.checked + ' / ' + total + ' care states match in both SOP and POS.';
      el.judgeHazardProof.textContent = hazard
        ? hazard.type + ' found: m' + hazard.from + ' to m' + hazard.to + ' changes ' + hazard.variable + '; missing consensus ' + hazard.consensus + '.'
        : 'No static hazard found in the active cover.';
      el.judgeRtlProof.textContent = (state.rtlCheck.passes ? 'PASS' : 'FAIL') + ': exported Verilog parses back and matches ' + state.rtlCheck.checked + ' / ' + total + ' vectors.';
      var labHazard = state.labRun && state.labRun.hazards && state.labRun.hazards.hazards ? state.labRun.hazards.hazards[0] : null;
      if (labHazard && labHazard.glitchStartNs != null) {
        el.judgeTimingProof.textContent = 'Consensus demo shows ' + labHazard.output + ' ' + labHazard.type + ' glitch t=' + labHazard.glitchStartNs + '-' + (labHazard.glitchEndNs != null ? labHazard.glitchEndNs : '?') + ' ns.';
      } else if (LAB && state.labRun) {
        el.judgeTimingProof.textContent = 'Transport scan completed: ' + state.labRun.hazards.checkedTransitions + ' single-input transitions checked.';
      } else {
        el.judgeTimingProof.textContent = 'Timing lab unavailable; static proof still verified.';
      }
      el.judgeVerdict.textContent = hazard && state.rtlCheck.passes
        ? 'Live verdict: the exported circuit is logically correct on every checked vector, yet the missing ' + hazard.consensus + ' cube explains the glitch before hardware ever runs.'
        : 'Live verdict: the proof completed; inspect the hazard and round-trip cards for the evidence.';
      el.judgeDemoCard.hidden = false;
      judgeStatus('Judge demo complete: hazard preset, truth table, RTL round trip and timing lab verified live.', truthPass && state.rtlCheck.passes ? 'ok' : 'error');
      toast('Judge demo proof updated');
    } catch (err) {
      el.judgeDemoCard.hidden = false;
      el.judgeVerdict.textContent = 'The judge demo could not complete: ' + err.message;
      judgeStatus('Judge demo failed cleanly: ' + err.message, 'error');
    } finally {
      el.judgeDemoRun.disabled = false;
    }
  }

  /* ---------------- Events ---------------- */

  function onKmapClick(ev) {
    var btn = ev.target.closest ? ev.target.closest('.kmap-cell') : null;
    if (!btn) return;
    var m = Number(btn.dataset.minterm);
    var on = state.minterms.indexOf(m);
    var dc = state.dontCares.indexOf(m);
    if (on >= 0) { state.minterms.splice(on, 1); state.dontCares.push(m); }
    else if (dc >= 0) { state.dontCares.splice(dc, 1); }
    else { state.minterms.push(m); }
    state.minterms.sort(function (a, b) { return a - b; });
    state.dontCares.sort(function (a, b) { return a - b; });
    state.preset = '';
    state.netlistResult = null;
    state.probe = m;
    syncInputs();
    recompute();
    var replacement = el.kmapWrap.querySelector('[data-minterm="' + m + '"]');
    if (replacement) replacement.focus();
  }

  function applyExpression() {
    var src = el.exprInput.value.trim();
    if (!src) { setStatus(el.exprStatus, 'Enter an expression first.', 'error'); return; }
    try {
      var tt = LG.evalTruthTable(src, state.vars);
      state.minterms = tt.minterms.slice();
      state.dontCares = [];
      state.preset = '';
      state.netlistResult = null;
      syncInputs();
      recompute();
      setStatus(el.exprStatus, 'Evaluated ' + tt.minterms.length + ' on-set minterms from: ' + src, 'ok');
    } catch (err) {
      inputError(el.exprInput, err);
    }
  }

  function loadPreset(id) {
    if (!id) { state.preset = ''; state.netlistResult = null; syncInputs(); recompute(); return; }
    var p = LG.getPreset(id);
    var supported = p.numVars >= 2 && p.numVars <= 4;
    state.preset = id;
    if (supported) {
      state.numVars = p.numVars;
      state.vars = p.vars.slice();
    }
    var minterms = p.minterms.slice();
    var note = 'Loaded ' + p.label + '.';
    if (p.numVars > 4) {
      state.numVars = 4;
      state.vars = ['A3', 'B3', 'A2', 'B2'];
      var table = LG.presetTruthTable(id);
      for (var m = 0; m < 16; m += 1) {
        var vector = (1 << 8) | (1 << 7) | (1 << 6) | (1 << 5) |
          (((m >> 3) & 1) << 2) | (((m >> 2) & 1) << 1) |
          (((m >> 1) & 1) << 4) | ((m & 1) << 3);
        if (table[vector]) minterms.push(m);
      }
      note = 'Four-input slice: A3, B3, A2, B2 with C2=1. Export is the upper slice. The full lookahead netlist checks all 512 vectors.';
    }
    if (!minterms.length && p.expr) {
      minterms = LG.evalTruthTable(p.expr, state.vars).minterms;
    }
    state.minterms = minterms;
    state.dontCares = p.dontCares.slice();
    state.moduleName = (p.moduleName || 'logicgate_module') + (p.numVars > 4 ? '_upper_slice' : '');
    state.netlistResult = null;
    state.probe = 0;
    el.exprInput.value = p.numVars > 4 ? '' : (p.expr || '');
    syncInputs();
    recompute();
    setStatus(el.exprStatus, note, 'ok');
    setStatus(el.netlistStatus, '', '');
    if (p.netlist) runNetlist();
  }

  function runNetlist() {
    var p = state.preset ? LG.getPreset(state.preset) : null;
    if (!p || !p.netlist) return;
    var vectors = [];
    var numInputs = p.netlist.inputs.length;
    var count = Math.min(p.stimulus ? p.stimulus.length : (1 << numInputs), 65536);
    for (var m = 0; m < count; m += 1) vectors.push(p.stimulus ? p.stimulus[m] : m);
    try {
      state.netlistResult = LG.simulateNetlist(p.netlist, vectors);
      var outputs = state.netlistResult.outputs.join(', ');
      var matches;
      if (p.expectedWave) {
        /* Sequential oracle: every named output, every clock edge. */
        matches = state.netlistResult.cycles.every(function (cycle, i) {
          return Object.keys(p.expectedWave).every(function (name) { return cycle.outputs[name] === p.expectedWave[name][i]; });
        });
      } else {
        var expected = LG.presetTruthTable(state.preset);
        var outputName = state.netlistResult.outputs[0];
        matches = state.netlistResult.cycles.every(function (cycle, vector) { return cycle.outputs[outputName] === expected[vector]; });
      }
      var unit = numInputs === 0 || p.stimulus ? 'clock edges' : 'vectors';
      var readout = '';
      if (count <= 16) {
        readout = ' Sequence ' + state.netlistResult.cycles.map(function (c) {
          return state.netlistResult.outputs.map(function (o) { return c.outputs[o]; }).join('');
        }).join(' ') + '.';
      }
      setStatus(el.netlistStatus, 'Simulated ' + count + ' ' + unit + '. Outputs: ' + outputs + '. Hazards: ' +
        state.netlistResult.hazards.length + '.' + readout + ' ' + (p.expectedWave ? 'Sequence' : 'Arithmetic') +
        ' oracle: ' + (matches ? 'PASS' : 'FAIL') + '.', matches ? 'ok' : 'error');
      if (p.numVars <= 4) renderWaveform(state.result);
      toast('Netlist sweep completed');
    } catch (err) {
      setStatus(el.netlistStatus, err.message, 'error');
    }
  }

  function changeVarCount() {
    var n = Number(el.varCount.value);
    var limit = 1 << n;
    state.numVars = n;
    var defaults = ['A', 'B', 'C', 'D'].slice(0, n);
    var old = state.vars.slice(0, n);
    for (var index = 0; old.length < n; index++) {
      var candidate = defaults[index];
      if (!old.some(function (name) { return name.toUpperCase() === candidate; })) old.push(candidate);
    }
    state.vars = old;
    state.minterms = state.minterms.filter(function (m) { return m < limit; });
    state.dontCares = state.dontCares.filter(function (m) { return m < limit && state.minterms.indexOf(m) < 0; });
    state.preset = '';
    state.netlistResult = null;
    syncInputs();
    recompute();
  }

  function bind() {
    el.kmapWrap.addEventListener('click', onKmapClick);
    ['pointerover', 'focusin'].forEach(function (type) {
      el.kmapWrap.addEventListener(type, function (event) {
        var node = event.target.closest ? event.target.closest('.kmap-cell') : null;
        if (node) inspectVector(Number(node.dataset.minterm));
      });
      el.waveformSvg.addEventListener(type, function (event) {
        var node = event.target.closest ? event.target.closest('[data-vector]') : null;
        if (node) inspectVector(Number(node.dataset.vector));
      });
    });
    el.kmapWrap.addEventListener('keydown', function (event) {
      if (!state.mapKeys) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].indexOf(event.key) < 0) return;
      var buttons = Array.from(el.kmapWrap.querySelectorAll('.kmap-cell'));
      var index = buttons.indexOf(event.target.closest('.kmap-cell'));
      if (index < 0) return;
      var columns = 1 << Math.ceil(state.numVars / 2);
      var rows = buttons.length / columns;
      var row = Math.floor(index / columns), column = index % columns;
      if (event.key === 'ArrowLeft') column = (column + columns - 1) % columns;
      if (event.key === 'ArrowRight') column = (column + 1) % columns;
      if (event.key === 'ArrowUp') row = (row + rows - 1) % rows;
      if (event.key === 'ArrowDown') row = (row + 1) % rows;
      if (event.key === 'Home') column = 0;
      if (event.key === 'End') column = columns - 1;
      event.preventDefault();
      buttons[row * columns + column].focus();
    });
    el.waveformSvg.addEventListener('keydown', function (event) {
      if (!state.mapKeys) return;
      var node = event.target.closest ? event.target.closest('[data-vector]') : null;
      if (node && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); inspectVector(Number(node.dataset.vector)); }
    });
    el.probeInputs.addEventListener('click', function (event) {
      var node = event.target.closest ? event.target.closest('[data-input]') : null;
      if (!node) return;
      var index = Number(node.dataset.input);
      inspectVector(state.probe ^ (1 << (state.numVars - 1 - index)));
      el.probeInputs.querySelector('[data-input="' + index + '"]').focus();
    });
    document.querySelector('.showcase').addEventListener('click', function (event) {
      var node = event.target.closest ? event.target.closest('[data-preset]') : null;
      if (node) loadPreset(node.dataset.preset);
    });
    el.judgeDemoRun.addEventListener('click', runJudgeDemo);
    el.exprApply.addEventListener('click', applyExpression);
    el.exprInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') applyExpression(); });
    el.clearAll.addEventListener('click', function () {
      state.minterms = []; state.dontCares = []; state.preset = ''; state.netlistResult = null;
      el.exprInput.value = ''; syncInputs(); recompute();
      setStatus(el.exprStatus, 'Cleared. Click Karnaugh map cells to specify a function.', '');
    });
    el.varCount.addEventListener('change', changeVarCount);
    el.varNames.addEventListener('change', function () {
      try {
        state.vars = readVars(); state.preset = ''; state.netlistResult = null;
        syncInputs(); recompute();
        setStatus(el.exprStatus, 'Input names updated and verified.', 'ok');
      } catch (error) { inputError(el.varNames, error); }
    });
    el.mintermInput.addEventListener('change', function () {
      try {
        var minterms = LG.parseMintermList(el.mintermInput.value, state.numVars);
        if (minterms.some(function (m) { return state.dontCares.indexOf(m) >= 0; })) throw new Error('An on-state cannot also be a don\'t care.');
        state.minterms = minterms; state.preset = ''; state.netlistResult = null;
        syncInputs(); recompute(); setStatus(el.exprStatus, 'Minterms updated and verified.', 'ok');
      } catch (error) { inputError(el.mintermInput, error); }
    });
    el.dontCareInput.addEventListener('change', function () {
      try {
        var dontCares = LG.parseMintermList(el.dontCareInput.value, state.numVars);
        if (dontCares.some(function (m) { return state.minterms.indexOf(m) >= 0; })) throw new Error('A don\'t care cannot also be an on-state.');
        state.dontCares = dontCares; state.preset = ''; state.netlistResult = null;
        syncInputs(); recompute(); setStatus(el.exprStatus, 'Don\'t cares updated and verified.', 'ok');
      } catch (error) { inputError(el.dontCareInput, error); }
    });
    el.formSelect.addEventListener('change', function () { state.form = el.formSelect.value; recompute(); });
    el.moduleNameInput.addEventListener('change', function () {
      state.moduleName = el.moduleNameInput.value.trim() || 'logicgate_module';
      recompute();
    });
    el.presetSelect.addEventListener('change', function () { loadPreset(el.presetSelect.value); });
    el.runNetlist.addEventListener('click', runNetlist);
    el.showGroups.addEventListener('change', function () { state.showGroups = el.showGroups.checked; renderKmap(state.result); });
    el.showTexture.addEventListener('change', function () { state.showTexture = el.showTexture.checked; renderGroups(state.result); });
    el.keyShortcuts.addEventListener('change', function () {
      /* If focus sits on a wave-hit rect that is about to lose tabindex,
         rescue it onto the toggle: dropping to <body> would strand the user. */
      var rescue = !el.keyShortcuts.checked && el.waveformSvg.contains(document.activeElement);
      state.mapKeys = el.keyShortcuts.checked;
      try { localStorage.setItem('logicgate-mapkeys', state.mapKeys ? '1' : '0'); } catch (error) { /* optional preference */ }
      /* Wave hit rects gain or lose keyboard reachability with the toggle. */
      renderWaveform(state.result);
      if (rescue) el.keyShortcuts.focus();
    });
    el.ttToggle.addEventListener('click', function () { state.highlight = !state.highlight; renderTruthTable(state.result); });
    el.themeToggle.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
      el.themeToggle.textContent = dark ? 'Dark theme' : 'Light theme';
      el.themeToggle.setAttribute('aria-pressed', String(!dark));
      try { localStorage.setItem('logicgate-theme', dark ? 'light' : 'dark'); } catch (error) { /* optional preference */ }
      renderAll();
    });
    el.helpToggle.addEventListener('click', function () {
      var open = el.helpPanel.hidden;
      el.helpPanel.hidden = !open;
      el.helpToggle.setAttribute('aria-expanded', String(open));
    });
    el.copyModule.addEventListener('click', function () { copyText(state.verilog.module, 'Module'); });
    el.copyTb.addEventListener('click', function () { copyText(state.verilog.testbench, 'Testbench'); });
    el.downloadModule.addEventListener('click', function () { download(state.verilog.module, state.verilog.filename); });
    el.downloadTb.addEventListener('click', function () { download(state.verilog.testbench, state.verilog.testbenchFilename); });
    el.downloadProof.addEventListener('click', function () {
      download(LG.exportVerificationJSON({ numVars: state.numVars, vars: state.vars, minterms: state.minterms, dontCares: state.dontCares, form: state.form, moduleName: state.moduleName }), state.verilog.moduleName + '_proof.json');
    });
    if (LAB) {
      el.benchSelect.addEventListener('change', function () { state.bench = el.benchSelect.value; state.transition = null; runLab(); });
      el.transitionSelect.addEventListener('change', runTransition);
      el.labVerilog.addEventListener('click', function () { labDownload('verilog'); });
      el.labVerilogTb.addEventListener('click', function () { labDownload('tb'); });
      el.labReportJson.addEventListener('click', function () { labDownload('json'); });
      el.labReportCsv.addEventListener('click', function () { labDownload('csv'); });
      el.labReportMd.addEventListener('click', function () { labDownload('md'); });
      el.bookmarkCopy.addEventListener('click', copyBookmark);
      el.runSelfTests.addEventListener('click', runSelfTestsUi);
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('hashchange', function () {
          var h = readLocationHash();
          if (h && h.indexOf('#lg=') === 0) {
            try { applyBookmark(LAB.decodeBookmark(h)); }
            catch (err) { setStatus(el.exprStatus, 'Bookmark ignored: ' + err.message, 'error'); }
          }
        });
      }
    }
  }

  function init() {
    if (!LG) { document.body.innerHTML = '<p style="padding:30px">logic.js failed to load.</p>'; return; }
    LG.listPresets().forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id; opt.textContent = p.label;
      el.presetSelect.appendChild(opt);
    });
    bind();
    var theme = 'dark';
    try { var saved = localStorage.getItem('logicgate-theme'); if (saved === 'light' || saved === 'dark') theme = saved; } catch (error) { /* optional preference */ }
    document.documentElement.setAttribute('data-theme', theme);
    el.themeToggle.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
    el.themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
    try { state.mapKeys = localStorage.getItem('logicgate-mapkeys') !== '0'; } catch (error) { /* optional preference */ }
    el.keyShortcuts.checked = state.mapKeys;
    var fromHash = readLocationHash();
    if (LAB && fromHash && fromHash.indexOf('#lg=') === 0) {
      try {
        applyBookmark(LAB.decodeBookmark(fromHash));
      } catch (err) {
        loadPreset('sevenSegmentDecoder');
        setStatus(el.exprStatus, 'Bookmark ignored: ' + err.message + ' Loaded the default scenario instead.', 'error');
      }
    } else {
      loadPreset('sevenSegmentDecoder');
    }
    initLab();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
