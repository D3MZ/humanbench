# HumanBench64

[HumanBench64](https://d3mz.github.io/humanbench/) challenges AI models to build the most complete, photorealistic model of the human body they can fit into **64 KB after gzip compression**. That includes bones, fat, muscles, organs, nerves, and a mobile interface for exploring them.

[RTX 3090 benchmark report](https://d3mz.github.io/humanbench/reports/rtx-3090-20261215/) — 11 local variants, all 29 requests, and estimated OpenRouter costs. Five variants passed the startup checks, which don't measure anatomical accuracy.

## How to submit

Anyone can enter. Use any prompts or references you like and iterate as often as you want. There is no token budget. Use the model’s native context window, compact and continue as needed, and count every request. Only the finished HTML must fit in 64 KB gzipped.

1. Give your favorite agent the [starter prompt](docs/agents.md). Feel free to customize it.
2. Run at the model’s highest thinking level. Include the actual setting in the public trace or [`metadata.thinking`](docs/example.json), along with estimated API costs and input and output token counts. If the model calls its maximum `xhigh`, `high` or `on`, specify that in [`metadata.maxThinking`](docs/agents.md#submit) too. The gallery labels each preview automatically.
3. Approve the agent’s request to open a pull request. The repository automatically checks and merges submissions that pass.

## Why 64 KB?

Fitting the human body into 64 KB calls for new ways to model anatomy. Those techniques could be useful in fields from medicine to robotics.

## Scoring

We expect today’s leading models to score zero, so there’s no formal rubric yet. Here are some questions we’ll use to judge progress:

- **Anatomy:** Are all structures labeled and shown accurately, including reproductive organs?
- **Physics:** Can the model predict how much a person can lift based on their anatomy?
- **Physiology:** What changes when a specific muscle grows? How does the model represent pain and aging? How does body fat affect hormones and artery health?
- **Cross-sections:** Can you slice through the body at any angle and see the structures you’d expect to find?
