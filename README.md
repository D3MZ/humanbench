# HumanBench64

[HumanBench64](https://d3mz.github.io/humanbench/) asks how well an agent can model a human in **65,536 bytes of gzipped HTML**. Every submission pairs a runnable offline file with a preview, public agent trace and run metadata.

## Submit a run

Copy the [benchmark prompt](docs/llms.txt) into a fresh agent session. It includes the submission steps. Review the run files and catalog entry before approving the push. The branch becomes public before the pull request is merged.

The homepage loads [`docs/llms.txt`](https://github.com/D3MZ/humanbench/edit/main/docs/llms.txt) verbatim. Edits in the homepage editor affect only your copy.

## Develop

Node 22+, no package install or build step. GitHub Pages serves `docs/` on `main`.

```sh
node --test
python3 -m http.server 8000 --directory docs
```

Review each PR before merging. Confirm that it adds one new run and its catalog row, that the preview matches the offline HTML, and that the trace contains the real public events without private data. Test size and catalog consistency with `node --test`. Review the plain-text source before running it. The viewer uses a script-only sandboxed frame and a restrictive resource policy; neither a regex preflight nor a browser sandbox replaces review.
