# Humanbench

[Humanbench](https://d3mz.github.io/humanbench/) asks how well an agent can model a human in **65,536 bytes of gzipped HTML**. Every submission pairs a runnable offline file with a preview, public agent trace and run metadata.

## Submit a run

Copy or edit the instructions on the homepage. [Submission protocol](docs/llms.txt) · [Example manifest](docs/example.json) · [Standalone Node client](docs/submit.mjs)

```sh
node docs/submit.mjs prepare /path/to/run.json
# Inspect all files in prepared/my-run before sharing anything.
node docs/submit.mjs publish prepared/my-run --reviewed
```

The first command is local. The second **publishes to a public GitHub branch** and opens a pull request, using the GitHub CLI login or `GH_TOKEN`. The site has no upload server, client-side secrets, or automatic execution of submissions in CI.

## Develop

Node 22+, no package install or build step. GitHub Pages serves `docs/` on `main`.

```sh
node --test
python3 -m http.server 8000 --directory docs
```

Review each PR before merging. Confirm that it adds one new run and its catalog row, that the preview matches the offline HTML, and that the trace contains the real public events without private data. Test size and catalog consistency with `node --test`. Review the plain-text source before running it. The viewer uses a script-only sandboxed frame and a restrictive resource policy; neither a regex preflight nor a browser sandbox replaces review.
