# ChipScope validation record

## Evidence for this build

| Check | Observed outcome | Interpretation |
|---|---|---|
| Core rule regression | 164 of 164 synthetic cases produced the expected multiset of finding codes | Exercises known formats and controls |
| Additional stress tests | 20 of 20 seeded defects detected, 0 of 20 controls flagged after fixes | Exercises selected syntax and report variations |
| Inputs-only FIFO walkthrough | Eight rule and location labels matched | Confirms scoring plumbing on a known example |
| Same sample including reports | 13 findings across 14 files | Five additional observations depend on reports |
| Synthetic scale check | 25,000 simple buffer instances counted in a Chromium session | Functional test on repetitive data, no industrial capacity claim |
| Browser integration | Folder, ZIP, gzip, Word, Excel, settings, report exclusion, incremental file addition, layout header and three exports exercised | No external requests observed in the test session |
| Offline helper | Simple selectable PDF text extracted successfully | No OCR or complex layout validation |

These are **development tests**. The first 150-case regression run exposed a follow-on placement flag on an invalid die. The first stress run detected 15 of 20 seeded defects and flagged one of 20 controls. Fixes addressed simple constant clock arithmetic, literal bus indices, concatenation widths, parameter defaults, named block closure and same-line generated instances. The cases were rerun after tuning. They are neither blind measurements nor a percentage accuracy estimate for production designs.

The stress test checks the presence of the target rule for each defect and absence of any rule on a control. It does not count extra findings on defect inputs. Counts in the UI may represent groups of occurrences. The full machine-readable results are in tests/results.json and tests/edge-results.json.

No licensed Cadence or Synopsys runs, real foundry decks, silicon data or independent customer designs were available for comparison. Full sign-off or commercial equivalence has not been demonstrated.

## How to measure performance on your own projects

1. Pick several legally authorized, completed designs. Keep their original input snapshots, tool versions, selected views, final run reports and waiver records separate. Use both working revisions and known failures. Include new designs from different IP families, PDKs and constraint styles.
2. Define the target task before testing. One example is catching netlist master and port mismatches that cause import or link errors. A different task is extracting negative slack from reports. Never mix these tasks in one prediction score.
3. An independent engineer should map each confirmed root cause to a file, source line and agreed rule identifier using the tool output and corrected revision. Resolve ambiguous cases and waivers explicitly. Label the entire selected scope, including cases missed by the checker. An engineer reviewing only the tool's findings cannot estimate recall.
4. Keep whole designs and all close revisions together when assigning development and held-out validation sets. Freeze the software and labels before evaluating the held-out set. Do not tune on the held-out results.
5. Use **Inputs only** on the exact files that existed before the target run. Exclude later reports, derived files, answers and log text manually too. Extension-based filtering alone cannot detect mislabeled files. To predict synthesis errors, include pre-synthesis files only. To predict place-and-route import errors, a mapped netlist is an appropriate input.
6. Export JSON. Create independently reviewed labels following tests/walkthrough-truth.json. Use the exact relative file paths and line numbers. Set exhaustive to true only for fully adjudicated data. Optional arrays named rules and files narrow the scope. Labels for real failures without current rules can use an agreed new identifier so the scorer counts them as missed within the selected scope.
7. Run **node score.cjs review.json truth.json** and inspect both error lists. It pairs one predicted record with one label on exact rule, path and line. Predictions at different lines can appear as both an extra and a miss. Keep separate records for grouped repeated failures and compare the first reported location using the same convention. Investigate skipped inputs before accepting a score.
8. Report precision, recall, missed critical errors, coverage and false alarms per design and rule family. Include cases with no predictions and track runtime, memory, versions and skipped data. Measure the time engineers actually save. Compare against the same project snapshots under the reference flow. A missed sign-off blocker deserves investigation even if average scores look high.

Precision is the fraction of predictions that match the labeled failures. Recall is the fraction of labeled failures detected. F1 is their harmonic mean. Undefined denominators are reported as null. There is no implied pass threshold. The included labels are illustrative and must never be used as independent evidence of commercial accuracy.

## Engineering work required for production qualification

A production successor should use validated HDL and library front ends with preprocessing and elaboration, explicit per-mode scenario resolution, and optional read-only imports from authorized tool exports. Validate every parser and rule separately against versioned, independently labeled data. Timing and physical sign-off require qualified analysis engines and correct process data. Never accept a zero-finding preflight as authorization to skip those runs.
