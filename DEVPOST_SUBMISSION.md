# LogicGate Devpost Submission

**Live demo:** [https://aariv.xyz/logicgate/](https://aariv.xyz/logicgate/)

**Video demo:** [Watch the YouTube walkthrough](https://youtu.be/yjgw9OChdvc)

## Inspiration

A Boolean equation can look correct while the minimizer, gate model, or hardware export quietly disagrees. LogicGate started from a simple question: what if every step from expression to circuit were visible, checkable, and available in one offline page?

## What it does

LogicGate is a zero-dependency browser workbench for exact digital logic synthesis. It parses Boolean expressions, builds truth tables, computes SOP and POS covers, draws Karnaugh map groups, compares gate costs, and exports Verilog-2001 modules with exhaustive testbenches.

Five one-click challenges make the behavior concrete: a cyclic cover that defeats a greedy choice, a hidden static hazard, a seven-segment decoder, a lookahead carry network checked across all 512 vectors, and a clocked two-bit counter. The one-click **Run 30s Judge Demo** button now sits above the workbench, loads the hazard preset through the real engine, replays truth-table and Verilog round-trip verification, and shows a live proof card connecting the missing consensus cube to measured glitch timing. A timing and hazard lab adds benchmark circuits with equivalence checks, critical-path estimates, transport-delay waveforms, structural Verilog exports, and an in-page self-test panel.

## How we built it

The JavaScript engine runs unchanged in Node and the browser. A recursive-descent parser feeds truth tables. Quine-McCluskey generates prime cubes, while exact branch-and-bound cover search minimizes terms first and literals second. BigInt coverage columns avoid aliasing in large charts.

The interface uses local HTML, CSS, SVG, and JavaScript. Keyboard and pointer inspection share the same input vector, so the map, waveform, probe, and gate readouts stay consistent. The exporter parses its own emitted logic back into the engine before reporting a pass, and independent tests compile generated Verilog with Icarus Verilog when that tool is available.

## Challenges

Several defects hid behind plausible demos. Operator precedence and postfix complements needed exact semantics. Thirty-two-bit cover columns could alias in large cyclic charts. The carry example needed a genuine generate and propagate network, correct bit ordering, and a full 512-vector sweep rather than a partial run.

The hardest interface problem was preventing stale certainty. Invalid input now blocks old exports, malformed bookmarks are ignored with a visible notice, focus survives redraws, and hazard claims are tied to explicit single-input transitions rather than visual coincidence.

## Accomplishments

- Exact covers are checked against independent cube oracles, including literal-cost ties.
- A seven-input cyclic regression preserves 48 nonessential care columns and returns the documented three-term, nine-literal cover.
- The carry lookahead network is checked against integer addition across all 512 input vectors.
- The hazard lab reproduces the documented 6 ns to 8 ns glitch interval in the consensus demo and shows the repaired output clean.
- Generated proof reports carry a SHA-256 tamper-detection digest over canonical JSON, labeled as unkeyed integrity protection rather than a signature.
- The application remains offline, self-contained, keyboard operable, and free of runtime dependencies.

## What we learned

Verification has to cross representation boundaries. A minimizer result means more when the exported text is parsed back, the testbench is independent, and the oracle checks both term count and literal cost. We also learned that clear negative states, such as blocked exports and rejected bookmarks, are part of correctness.

## What's next

Planned extensions are sequential RTL export, editable gate netlists, technology-specific cost models, automatic hazard-free cover insertion, and eventually measurements from physical hardware. Those additions would connect logical equivalence to device timing without hiding the difference between the two.

## AI assistance disclosure

AI coding assistance was used during project refinement and documentation, including preparation of this submission copy. The maintainer reviewed, edited, and tested the final work.
