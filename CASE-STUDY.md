# Case study: Kocak EKG Simulation

## The training problem

A waveform alone does not let a learner practise using a monitor. This project puts a display, virtual sensors, scenario changes and event review into one local workflow. A learner can repeat the same fictional scenario and see how changes are represented, without needing physical equipment or patient data.

Özay Kocak defined the learning workflow, feature scope and acceptance checks, and directed the implementation with Codex. The resulting software is a personal portfolio project, not an independently validated clinical or teaching product.

## Product and engineering decisions

| Decision | Why it matters |
| --- | --- |
| Keep the simulation state separate from the presentation | The instructor-facing scenario workspace and the learner-facing monitor can show different controls without changing the source of truth. |
| Separate synthetic scenarios from reference recordings | Scenario values remain generated. The source and identity of a recorded reference trace are labelled rather than inferred from the display. |
| Keep a record of events and trends | A learner can review what happened after an exercise instead of relying on the last monitor screen. |
| Give the portfolio build its own visual identity | The interface uses an independently drawn enclosure, project name, icon and quick guide. It does not redistribute manufacturer manuals or artwork. |

The TypeScript app renders the monitor with PixiJS, builds web assets with Vite and can run in a local Electron shell. Scenario controls and simulated signals are not connected to medical hardware.

## Verification

- The TypeScript check and Vite production build completed on this source snapshot. All 18 selected regression tests passed, including the eight reference-case checks.
- A hidden Electron smoke test loaded the production app, initialized the monitor and verified that the simulated power button responded. A loopback browser check opened the embedded scenario workspace.
- Each of the four embedded 500 Hz PTB-XL records matched its corresponding official v1.0.3 recording byte for byte and by SHA-256. Eight automated tests covered reference capture, twelve-lead print output and replay, including the transition back to a synthetic recording and a simulated contact interruption.

These are software and data-integrity checks. They do not measure clinical accuracy, safety, learner outcomes or suitability for clinical work.

## Distribution boundary

Only reviewed files belong in a public snapshot. The application showcases independently implemented training behavior and a separate visual identity; it does not redistribute private replay fixtures, manufacturer reference materials, old builds, local profiles or training corpora. Retain the applicable attribution and licence notices with each distribution, including the [PTB-XL v1.0.3](https://physionet.org/content/ptb-xl/1.0.3/) recordings under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Do not treat the article or database licence for one component as clearance for any separately sourced artifact.
