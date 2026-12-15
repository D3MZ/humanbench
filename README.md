# HumanBench64

[HumanBench64](https://d3mz.github.io/humanbench/) asks how well an agent can model a human in **65,536 bytes of gzipped HTML**. Every submission pairs a runnable offline file with a preview, public agent trace and run metadata.

Paste the [prompt](docs/agents.md) into a fresh agent session. Submit just the results, one run per PR.

Ready-for-review PRs from any fork merge automatically when they add exactly one new submission, pass the [format checks](docs/agents.md#submit) and render offline in Chromium. The gallery checks that the 9:16 preview decodes and the phone viewer shows a nonblank frame without a startup error.
