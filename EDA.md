# Tool validation

[Open ChipScope](https://bodahemanth2708.github.io/chipscope-vlsi/) · [View public measurements](https://github.com/bodahemanth2708/chipscope-vlsi/actions/workflows/eda.yml)

ChipScope supports two separate operations. The browser scans static evidence on your machine. An optional command-line runner executes synthesis and implementation in the official OpenROAD Flow Scripts (ORFS) Linux container. The website never launches tools on your computer or asks you to put designs in a repository.

## Reproduce the public experiment

Use Node.js 20+ and Docker with Linux x86-64 containers. Download and extract the repository or clone it, then open a terminal in its root. Each command needs a **new** output folder. The first pull requires internet access and several GB of available disk. The runner uses four threads and the image digest recorded in validate.cjs. Keep enough memory available for synthesis and routing.

    node validate.cjs run gcd gcd-run
    node validate.cjs run ibex ibex-run

GCD uses Nangate45. Ibex uses SKY130 HD. Both use the public designs, platform data and configurations bundled with the pinned image. For upstream details see the [ORFS tutorial](https://openroad-flow-scripts.readthedocs.io/en/latest/tutorials/FlowTutorial.html) and [Docker instructions](https://openroad-flow-scripts.readthedocs.io/en/latest/user/BuildWithDocker.html). The selected image revision matters. To reproduce a different run, set ORFS_IMAGE to its exact openroad/orfs@sha256 digest.

1. Open **Tool validation** on the home screen. Select **Select report files** and load **evidence.rpt**. Look at **Tool evidence** for the measured slack, design size and routing markers. Check **Findings** for negative timing and flow problems.
2. Inspect **comparison.json** for the baseline, line numbers, reference diagnostics, missed faults and unrelated control findings. The original **finish.json**, **route.json**, **flow.log** and available text reports are separate evidence. Raw slack and area values retain the flow's report units. Confirm units and corners in the tool outputs. Keep run directories separate. A full directory also contains intentionally broken netlists.
3. To analyze the saved raw run locally again, use `node validate.cjs analyze gcd-run`. This requires the locally generated files, including the netlists and Liberty model. CI archives only selected evidence and logs for 14 days. The **Physical design validation** workflow can be started manually on GitHub by a repository maintainer. It only runs the two bundled examples.

## Repeat the gate checks quickly

Run only synthesis and link comparisons with `node validate.cjs probe ibex ibex-synth` or `node validate.cjs probe gcd gcd-synth`. The [gate validation workflow](https://github.com/bodahemanth2708/chipscope-vlsi/actions/workflows/gates.yml) automates these checks for public designs. This mode skips physical implementation, final timing and DRC. The original full-flow and gate checks have separate records. Compare the checker version and revision before using any result.

## Private projects

For a reviewed, self-contained ORFS project, put **config.mk** at its root. Reference input paths under **/project** in that file, select an installed platform and keep all output under WORK_HOME. Use a new output folder outside the input directory. For example, from a terminal in the repository use

    node validate.cjs run trusted /local/private-output /absolute/path/to/reviewed-project

This mode runs project Make and Tcl code. Review the code, licenses, toolchain and environment first. Use an approved isolated machine. The input is mounted read-only, output is writable and the flow container has networking disabled. Never put private inputs or outputs inside the public repository, public CI, artifacts or issues. Use absolute paths outside the repository for both folders on sensitive work. No private benchmark is submitted by the app. Controlled edits are disabled in trusted mode.

If all you have is a netlist and archived Genus reports, select the mapped Verilog, matching SDC, gate histogram, area, timing and timing lint reports together in the browser. A single flat mapped module and one gate histogram allow a count comparison by cell type. Missing libraries remain a review item. Reported slack covers only the paths and corners actually shown. This operation cannot rerun the original synthesis.

## Interpreting results

A successful full-flow measurement means that the prescribed run produced final output and the required metrics, and the scoped reference checks agreed. **A successful measurement can still contain a failing design.** Inspect setup and hold slack, TNS and detailed routing DRC separately. No inference about foundry DRC, LVS, power, CDC, functional equivalence or manufacturing readiness follows from a generated layout.

The experiment reads the synthesized design and its Liberty model in Yosys, selects the explicit design top, flattens the active hierarchy and writes a structural control. The original mapped file stays separate. ChipScope's instance count must equal Yosys's non-internal cell count. The experiment changes one cell type or one named pin at the first, middle and last matched active instances, one edit per copy. ChipScope scans only the netlist and library. A trial is eligible only when the unmodified design linked, Yosys rejected the changed identifier for the intended reason, and the checker read the inputs without suppressed findings. Exact rule, altered identifier and line must match. The CLI uses a larger finding budget than the interactive display and logs unrelated findings separately. A report round trip checks the parser against exported numeric metrics. Six deliberate edits per design test only two classes of defects. Treat these as development tests, never as an industrial accuracy percentage. See [validation methodology](VALIDATION.md) for independent held-out scoring.

Run `node validation-tests.cjs` to test report import, mismatch detection and incomplete measurements without Docker.


## Development observations

The [initial gate run](https://github.com/bodahemanth2708/chipscope-vlsi/actions/runs/52045995720) tested the unflattened ORFS output. Yosys accepted the unmodified netlists. On Ibex, the checker flagged two edited references that Yosys accepted, both near the first cell in a file with several potential roots. Only four of six Ibex edits were confirmed in that run. These two disagreements remain part of the record. The subsequent active-hierarchy benchmark uses a different, explicit scope. Scanning the original multi-module text alone can still surface unused logic.

The [earlier GCD measurement](https://github.com/bodahemanth2708/chipscope-vlsi/actions/runs/52045429959) in the app is a snapshot of an actual flow. Setup slack and TNS were negative despite zero reported detailed routing violations. The checker also raised 137 unrelated comment warnings on its library control. The lexer was corrected and the synthesis-only rerun eliminated the warnings. Neither control is a measure of independent industrial accuracy.
