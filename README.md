# HumanBench64

[HumanBench64](https://d3mz.github.io/humanbench/) gives models 64KB (gzip) to build the most comprehensive model of a human possible (photo-realistic with all bones, fats, muscles, organs, nerves, etc) mapped and wrapped in a friendly mobile UI interface. 

About this benchmark
1. Anyone can submit.
2. No limits on prompting, timing, what references / hill climbing you do, or anything of the sort.
3. Submissions include traces, estimated API costs for that model, in and out tokens. This is for reproducibility. 
4. Easy to do -- Paste the [prompt](docs/agents.md) to your favorite agent and approve the agent to post a PR to this repo. The repo will automatically check and merge. Again, feel free to play around with the prompt and try and beat everyone else's submission. 

Why
1. You need novel modelling in order represent the body under this constraint. 
2. Lots of direct useful applications from medicine to robotics.

Scoring - All current frontier models will get a zero so building a rubric is kinda stupid. But, it'll be immediately obvious when to score because you'll be able to answer questions like:
1. Are sexual organs realistically presented? Models aren't trained on NSFW, so this will be straight out of distribution for them. For this to pass, it'll require nuance on where the SFW line is.
2. Is everything labelled, is the physics accurately represented? Can I predict how much someone can lift based on X?
3. Is the system actually modelled? Can I see the impacts of increasing muscle mass in certain areas? How is pain modelled? What about being fat <> hormone <> artery relationship? How does ageing modelled? etc.
4. Can I do arbitrary cross sections and see everything realistically presented?