# ChipScope

[Open the live app](https://bodahemanth2708.github.io/chipscope-vlsi/) · [Run Yosys and OpenROAD](EDA.md) · [See public validation runs](https://github.com/bodahemanth2708/chipscope-vlsi/actions/workflows/eda.yml)

Version 1.2 improves cell linking, interface checks, report interpretation and detection of incomplete scans. See [changes and CI policy](#what-changed-in-12).

Version 1.1 introduced a separate local Docker runner, a Tool evidence tab, gate-count reconciliation and Genus timing report parsing. Choose Tool validation on the home screen. Use only public designs in GitHub Actions.

A browser-based VLSI project checker that works from specifications through sign-off reports. Inspect cross-file mismatches, review the source lines and export findings. Design files are processed locally in a browser worker. No EDA licenses, installation, account or API keys are needed for the checker.

**Try it** by opening [ChipScope.html](ChipScope.html) from a downloaded copy of this repository and choosing **Run example**. A static host can serve the same build from [index.html](index.html).

**Engineering scope** — ChipScope is a preflight checker. Run your qualified synthesis, timing and physical verification tools before making sign-off decisions. See [the validation record](VALIDATION.md) for test results, methods and limitations.

**Protect design data.** Use only data you are authorized to process. Keep company PDKs, layouts, netlists, report exports and design files out of public issues and pull requests. Reproduce problems with minimal synthetic data. For restricted work, use a reviewed local copy in your approved environment.

## First session

1. Choose **Run example**. The small illustrative FIFO bundle contains 14 intentionally incomplete files. It is a teaching fixture and cannot be implemented as a finished chip.
2. Select **SDC.TARGET**. The specification asks for 200 MHz, which corresponds to 5 ns. The SDC declares 4 ns. Look at both lines. A deliberately tighter constraint can be reasonable, so this is a review item.
3. Open **Project settings**. Select **Inputs only** and apply. The sample now has eight static findings. In the combined mode there are 13 findings, five of which depend on report contents.
4. Use **Clear**. Choose a design folder or select files. Add a folder for any missing views. Adding files rescans the selection. A matching relative path replaces its previous file. Selecting personal inputs while in the example replaces the demo. Export labels before rescanning.
5. Open **Stage coverage** for recognized evidence and gaps, **Files** for skipped or limited files and **Design data** for interpreted values. A stage can have inputs and serious defects at the same time.
6. Label individual findings as confirmed or false alarms, then export the review. JSON retains nearby source lines, relative paths, evidence and labels. CSV lists the findings. Printable HTML contains summaries, file references and evidence gaps. All exports may be confidential.

## How to choose a meaningful input set

Choose one top, one design revision and the matching PDK release. For timing work choose a coherent set of modes and corners. Avoid a parent folder containing obsolete snapshots and several unrelated PDKs. Supply the relevant technology LEF, cell and macro LEFs, correct timing models, top-level HDL, mapped netlist, SDC and MMMC setup. Keep a separate directory for trusted results of the same run.

Names such as chip_mapped.v, chip_netlist.v, chip.vg and tb_chip.sv help distinguish design views. Use an .rpt or .log extension for text reports. Arbitrary binary data should be exported to a supported text view by its authorized tool. An SDC period is compared only when a time unit can be derived from set_units, the user setting or a consistent recognized Liberty unit. Verify the actual command unit for your flow.

Use labeled values in a text file such as targets.spec, in the Project settings box or in a supported document. For example

    Top module: packet_fifo
    Process node: 130 nm
    Clock port: core_clk
    Target frequency: 200 MHz
    Max skew: 0.10 ns
    Power budget: 6 mW
    Max IR drop: 55 mV
    Coverage: 95 %

Clock period with explicit time units is also accepted. Conflicting values are flagged. Use separate scans for multiple target frequencies. The parser handles selected field names in English. It cannot interpret arbitrary prose or infer an architecture from a product specification. Verify the extracted fields before relying on a comparison.

## What the checks mean

| Stage | Automatic checks or evidence | Requires engineering or qualified tools |
|---|---|---|
| Requirements | Target values, conflicting sources, top identity, unit conversion, selected limits | Architectural completeness, modes, behavior and requirement traceability |
| RTL | Verilog and SystemVerilog delimiter, scope, module, direct assignment width, duplicate drive, basic named pin and cycle checks. Limited VHDL entity and port checks | Full parsing, elaboration, macro expansion, signed expressions and functional correctness |
| Verification | Testbench and assertion markers, UVM errors, selected lint, CDC, RDC, simulation and coverage results | Run simulation, formal, lint, CDC and RDC |
| PDK | Node hints, technology layer and site names, Liberty cells and pins, corner interfaces, LEF sizes, SPICE subcircuit names and include paths | Foundry compatibility, models, encrypted IP, RC calibration and process rules |
| Constraints | Clocks, literal get_ports and clock targets, simple I/O directions, ratios, exception breadth, selected MMMC references, basic UPF domains | Runtime Tcl collections, path sensitization, complete scenario and low-power intent |
| Synthesis and DFT | Mapped cell and pin resolution, view consistency, simple feedback, equivalence and test report patterns | Mapping, logic equivalence, scan insertion, ATPG and fault simulation |
| Floorplan and placement | DEF identity, rectangular die coordinates, section counts, placement origins, units, row sites and power net markers | Exact shapes, overlap, density, placement and power integrity |
| CTS | Recognized CTS evidence and skew versus explicit budget | Clock tree synthesis, variation and propagated clock analysis |
| Route and extraction | Layer names, SPEF identity and selected units and sections, route and antenna summaries | Detailed routing, congestion, geometry, antenna and parasitic extraction |
| STA | Existing WNS, TNS, violated path, unconstrained and electrical limit patterns | Delay calculation, PVT, SI, variation, coverage and timing closure |
| Final checks | GDSII or OASIS signature, selected DRC, LVS, IR, EM and power results | Geometric DRC, LVS comparison, reliability analysis and foundry sign-off |

The structural dependency graph traces simple continuous assignments and simple named scalar connections to cells with visible Liberty functions. It avoids inferring arcs through recognized sequential primitives. Hierarchy, vector permutations, enable conditions and black boxes can hide or invalidate a cycle. Width analysis understands some numeric ranges, simple parameter defaults and concatenations. Instances may override those defaults. A report line can describe an older or intermediate iteration. Check run provenance and waivers.

**Error** means direct negative evidence in the visible text or a reported violation. **Review** means the conclusion depends on context. **No evidence** means no recognized marker. A project can intentionally omit an optional stage. The UI deliberately has no approval or tape-out score. Findings are grouped by rule and object in some paths. File and line numbers apply to the text read by the checker. Word and spreadsheet coordinates refer to extracted text.

## Privacy and limits

- The app uses an in-tab worker. It never executes project scripts, sends design files to an API or writes project data to browser storage. Use an approved workstation and follow your employer's and foundry's data rules. Use trusted archives and a current browser. Protect exported snippets as source code.
- Up to 2,500 entries, 40 MiB per text file and 160 MiB of decoded input per scan. Additional decompression and tab-memory limits apply. Use selected views for large production libraries. Very long lines can be shortened in line-based parsers. At most 60 displayed findings per code, 1,200 total and 100 metrics are retained. Narrow the selection if suppression is reported.
- Browser imports include common UTF-8 text, ZIP stored or deflated entries, gzip, basic DOCX paragraphs and XLSX cell values. Nested archives, protected documents, advanced sheets, scanned documents and OCR are outside scope. GDSII and OASIS receive signature checks only. Proprietary binary databases require text exports. The checker cannot verify a PDK from a nanometer label.
- For PDF requirements, paste selectable text or use the optional local helper with Python 3.10+ and pypdf installed. Run **python pdf_to_spec.py input.pdf targets.spec**. It writes a new file and will not replace an existing one. Check table extraction, symbols and units manually. The browser app itself needs no Python.

## Linux or Windows command line

An optional Node.js 18+ frontend uses the same rule engine. It accepts local UTF-8 text and gzip and skips symlinks. Extract ZIP and Office inputs or use the browser version. Run from this package directory. Save outputs outside the input folder.

    node scan.cjs examples/walkthrough --inputs-only > review.json
    node score.cjs review.json tests/walkthrough-truth.json
    node scan.cjs examples/walkthrough --time=ns > combined.json

The optional --fail-on-error flag exits with code 1 for reported errors. Code 2 indicates command failure. Exit code 0 never certifies a design. The scorer accepts a JSON review from either frontend when its mode is Inputs only. Match the exact relative paths used by that frontend. See VALIDATION.md before using the scoring script.

## Source and rebuild

The src directory contains JavaScript, HTML and CSS. build.cjs assembles the engine and standalone desktop file. No packages are downloaded. Use a current Node.js release.

    node build.cjs
    node tests/regression.cjs
    node tests/edge-cases.cjs

## Technical references

- [LEF/DEF 5.8 language reference, DEF units](https://coriolis.lip6.fr/doc/lefdef/lefdefref/DEFSyntax.html)
- [OpenROAD design input and linking](https://openroad.readthedocs.io/en/latest/main/openroad/README.html)
- [OpenSTA guide and examples](https://openroad.readthedocs.io/en/latest/main/openroad/sta/doc/Examples.html)
- [OpenLane physical verification and sign-off stages](https://openlane2.readthedocs.io/en/latest/getting_started/newcomers/index.html)
- [SKY130 standard cell library families](https://skywater-pdk.readthedocs.io/en/main/contents/libraries/foundry-provided.html)

These references inform selected checks. ChipScope does not embed those EDA tools and is not affiliated with their developers or commercial vendors.

## What changed in 1.2

Run `node tests/audit.cjs` to check 58 directed cases, including controls, source locations, command exit codes and scope boundaries. The examples were reconstructed from a review of version 1.1. They are development tests. No design accuracy percentage follows from the number passing.

* The Verilog scanner follows comma-separated instance lists and keeps individual pin locations. It checks excess positional arguments when a unique HDL definition is available. A simple assignment under an explicit `default_nettype none` directive can flag an undeclared right-hand signal. These checks do not implement full SystemVerilog elaboration.
* Top port checks compare directions, simple packed widths, ordered bounds and port names. Review additions such as scan ports, split buses and intended renames. Select matching revisions and one scenario. Library checks compare signal pins across logical and physical views separately and recognize declared supplies.
* LEF and DEF keep line positions across comments. File references use the selected project root and the file's directory. Supply `--project-root=/original/design/root` on the CLI to map absolute references in a relocated project. Missing, ambiguous and unreadable references have separate diagnostics. No referenced script is executed.
* Report checks distinguish total, waived and outstanding counts in supported summaries. Inconsistent counts require review. An explicit zero failed-test count does not trigger a failure by itself.
* An incomplete scan is visible when files or checks hit recognized limits. The structural graph can cover fewer instances than the inventory. A processed scan still has separate stage evidence gaps.

### Use an explicit CI policy

```sh
node scan.cjs project --inputs-only --fail-on-error --fail-on=NET.PIN,NET.UNRESOLVED,NET.VIEWS,NET.ARITY,LINK.INTERFACE,PATH.MISSING,PATH.UNREAD,PATH.AMBIGUOUS --require=rtl,clock --require-complete
```

Choose markers for the stage under review. For example, omit `--require=rtl,clock` for a standalone library review. Use `--fail-on-review` to block on any review or error. The JSON separates `scanStatus`, `coverage` and `policy`. Exit 1 indicates a configured finding, 2 a command failure, and 3 missing required evidence or enforced incomplete coverage. Exit 3 takes priority over 1. Without a policy the CLI reports findings without blocking. A passing policy does not certify functional correctness, timing closure or manufacturability.
