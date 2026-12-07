# Kocak EKG Simulation

A local vital-monitor training simulator built with TypeScript, PixiJS and Electron. It gives a learner a fictional scenario, an interactive monitor and a record of what happened. It is an independent portfolio project, not a medical device or a substitute for clinical training, diagnosis, monitoring or treatment.

![Monitor displaying waveforms and vital signs in a synthetic training scenario](docs/images/synthetic-monitor.png)

## What the simulator shows

- **Scenario workspace:** select a fictional case, adjust scenario inputs and change virtual sensor connections.
- **Interactive monitor:** view simulated waveforms, vital values and alarms, and explore monitor controls. Training therapy modes affect the simulation only.
- **Debrief:** review saved events and trends or revisit a recorded session. Twelve-lead recordings and print workflows are also represented.
- **Reference cases:** four explicitly labelled [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/) examples are kept separate from generated training waveforms. The simulated scenario values are not live readings.

![Scenario workspace showing settings for synthetic virtual sensor connections](docs/images/scenario-workspace.png)

## Run from source

Use the Node.js version supported by the pinned toolchain and pnpm. From the project root:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the loopback address printed by Vite. Choose **Scenario**, prepare a fictional case and explore the display and scenario controls. The portfolio interface opens in English. To build production web assets, run `pnpm build`. The Electron desktop build is a separate target.

## Project notes

Read the [case study](CASE-STUDY.md) for product decisions and verification. The screenshots are from the actual application running a fictional case. No hardware manufacturer endorses or supplies this application.

The application and its bundled material do not share a single licence. Keep the PTB-XL credit and licence notice with any portion that includes the reference recordings; other third-party components carry their own notices. No open-source licence for the application code is granted by this README. Do not enter real patient information.


## Scope of this edition

This edition includes the simulator’s complete workflow, the four attributed PTB-XL reference cases and the experimental numerical rhythm-analysis models. The linked research datasets and revised annotation files used during development are not redistributed. The code and the data served with it do not share one blanket licence. Experimental rhythm hints are for software demonstration only; no diagnosis or clinical inference is intended.

See the [third-party material and credits](public/THIRD_PARTY_NOTICES.md) and [PTB-XL attribution](public/ptb-xl-NOTICE.txt).
