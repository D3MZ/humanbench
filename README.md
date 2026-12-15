# HumanBench64

[HumanBench64](https://d3mz.github.io/humanbench/) asks how well an agent can model a human in **65,536 bytes of gzipped HTML**. Every submission pairs a runnable offline file with a preview, public agent trace and run metadata.

## Submit a run

Copy the [benchmark prompt](docs/agents.md) into a fresh agent session. Open a PR adding one folder of any name under `submissions/` with `index.html`, a 9:16 phone preview (`preview.webp`, `preview.png` or `preview.jpg`), a public message array in `trace.json` and [run.json](docs/example.json). Review all files before pushing. PRs are public and automated credential checks are limited.

GitHub Actions checks the submission, computes statistics and builds the gallery. Non-draft PRs opened and updated by the repository owner from this repository into `main` automatically squash-merge after the build passes if they only add one four-file submission. Keep the PR in draft until review is complete. Forks and other changes require a manual merge. Merging to `main` deploys the generated site to GitHub Pages. The original entry lives in `docs/runs/`.

The homepage renders [agents.md](docs/agents.md) as read-only Markdown. Copy preserves the original source.

## Public traces

Use `trace.json` for any harness. Include the user request, assistant output, tool calls and results. Submit a public message array, a `messages`, `events` or `trace` wrapper, or JSONL. Remove sensitive content before pushing. The original file is public.

The build recognizes Pi messages, OpenAI tool calls, Anthropic tool blocks and Codex public events. For other formats, use `user` and `assistant` messages with `content`, `tool_call` with `name` and `arguments`, and `tool_result` with `content`. Include the prompt separately in the array if the harness omits it. Supply missing model and UTC end time in `run.json`.

Every run needs a numeric USD cost. If any assistant turn lacks `usage.cost.total`, supply the full run total in `metadata.costUsd`. For subscription runs, estimate from uncached input, cache reads, cache writes and output at the provider’s published API rates. Set `metadata.costSource` to `"estimated"` for estimates, shown with `~`. Never substitute zero or `null` for an unknown cost.

## Develop

Use Node 22+ and a fresh output directory.

```sh
npm ci --ignore-scripts
node --test
node build.mjs _site
python3 -m http.server 8000 --directory _site
```

Review each PR before merging. Confirm that it adds one new submission folder, that the preview matches the offline HTML, and that the trace contains the real public events without private data. Review the plain-text source before running it. The viewer uses a script-only sandboxed frame and a restrictive resource policy; neither a regex preflight nor a browser sandbox replaces review.
