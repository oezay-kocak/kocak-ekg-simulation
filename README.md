# Kocak EKG Simulation

A local vital-monitor training simulator built with TypeScript, PixiJS and Electron. It gives a learner a fictional scenario, an interactive monitor and a record of what happened. It is an independent portfolio project, not a medical device or a substitute for clinical training, diagnosis, monitoring or treatment.

![Monitor displaying waveforms and vital signs in a synthetic training scenario](docs/images/synthetic-monitor.png)

## What the simulator shows

- **Scenario workspace:** select a fictional case, adjust scenario inputs and change virtual sensor connections.
- **Interactive monitor:** view simulated waveforms, vital values and alarms, and explore monitor controls. Training therapy modes affect the simulation only.
- **Debrief:** review saved events and trends or revisit a recorded session. Twelve-lead recordings and print workflows are also represented.
- **Reference cases:** four explicitly labelled [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/) examples are kept separate from generated training waveforms. The simulated scenario values are not live readings.

![Scenario workspace showing settings for synthetic virtual sensor connections](docs/images/scenario-workspace.png)

## Two-minute reviewer path

Use **Node.js 24.22.3** (see [.node-version](.node-version)) and **pnpm 11.25.0**. From a fresh checkout, the browser preview needs no Electron window, Windows installer, account, or medical equipment. With Node installed:

~~~sh
npm install --global pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm dev
~~~

Open the loopback address printed by Vite. Choose **Scenario**, select a fictional case, then return to the simulated monitor. Connect or disconnect a virtual sensor to see how the display changes. For a first review, stay with the synthetic scenario; the reference recordings and experimental rhythm hints are separate.

Run the same source checks as the [verification workflow](.github/workflows/verify.yml):

~~~sh
pnpm test
pnpm build
~~~

The tests cover selected signal, session-runner and reference recording behavior. The build checks TypeScript and generates the browser assets. These are not clinical validation, and CI does not produce a Windows executable. The separate Electron desktop target is available from source with **pnpm desktop**.


## Project notes

Read the [case study](CASE-STUDY.md) for product decisions and verification. The screenshots are from the actual application running a fictional case. No hardware manufacturer endorses or supplies this application.

The application and its bundled material do not share a single licence. Keep the PTB-XL credit and licence notice with any portion that includes the reference recordings; other third-party components carry their own notices. No open-source licence for the application code is granted by this README. Do not enter real patient information.


## Scope of this edition

This edition keeps three things distinct: fully synthetic scenarios, four attributed PTB-XL reference recordings, and experimental numerical rhythm-analysis models. The models are demonstrations, not validated classifiers. The separate research datasets and revised annotation files used during development are not redistributed. The credits document records their provenance; it does not establish a right to redistribute those underlying source materials or grant a blanket licence to the code or bundled data.

See the [third-party material and credits](public/THIRD_PARTY_NOTICES.md) and [PTB-XL attribution](public/ptb-xl-NOTICE.txt).
