# HumanBench64

[HumanBench64](https://d3mz.github.io/humanbench/) asks how well an agent can model a human in **65,536 bytes of gzipped HTML**. Every submission pairs a runnable offline file with a preview, public agent trace and run metadata.

## Submit a run

Copy the [benchmark prompt](docs/agents.md) into a fresh agent session. Open a PR adding one folder under `submissions/<id>/` with `index.html`, a 9:16 phone preview (`preview.webp`, `preview.png` or `preview.jpg`), a public message array in `trace.json` and [run.json](docs/example.json). Match the folder name to the run ID. Review all files before pushing. PRs are public and automated credential checks are limited.

GitHub Actions checks the submission, computes statistics and builds the gallery. Merging to `main` deploys the generated site to GitHub Pages. The original entry lives in `docs/runs/`.

The homepage loads [`docs/agents.md`](https://github.com/D3MZ/humanbench/edit/main/docs/agents.md) verbatim. Edits in the homepage editor affect only your copy.

## Develop

Use Node 22+ and a fresh output directory.

```sh
node --test
node build.mjs _site
python3 -m http.server 8000 --directory _site
```

Review each PR before merging. Confirm that it adds one new submission folder, that the preview matches the offline HTML, and that the trace contains the real public events without private data. Review the plain-text source before running it. The viewer uses a script-only sandboxed frame and a restrictive resource policy; neither a regex preflight nor a browser sandbox replaces review.
