# AI Decision Lab

[**Open the lab**](https://decisions.josenuevo.dev/) · [Methods](https://decisions.josenuevo.dev/methods/) · [Presenter guide](PRESENTER.md) · [Study files](study/README.md)

A router has to reply with a single letter. The endpoint it selects must support JSON. What happens when the prompt says “JSON required”?

For Qwen3.5 9B, the one-letter parser rejected all 96 replies. Adding `Endpoint:` brought that to zero. The choices inside the rejected replies had been right 45 times. After the fix, 42 were right. [See the recount](https://decisions.josenuevo.dev/methods/).

Try the decision first, then compare it with recorded answers to the same synthetic request. All five experiments run in your browser. The app has no inference backend, user account, tracking script or API key. It uses static Astro pages and plain JavaScript.

| Experiment | Try it |
| --- | --- |
| [You vs AI](https://decisions.josenuevo.dev/#challenge) | Choose the cheapest eligible route before seeing the model reply. Switch between 96 cases and two recorded routes. |
| [Fix the Prompt](https://decisions.josenuevo.dev/#prompt) | Change the subject, inspect a recorded retry or request a JSON schema. The parser and the decision get separate verdicts. |
| [Beat the Bias](https://decisions.josenuevo.dev/#bias) | Swap order or labels independently. Follow the candidate, even when its letter changes. |
| [Model Arena](https://decisions.josenuevo.dev/#arena) | Explore seven local checkpoints and nine hosted routes in separate views. |
| [Would You Ship It?](https://decisions.josenuevo.dev/#ship) | Price a wrong decision, set a review cost and choose a coverage target. Compare policies against a manual baseline. |

## Run locally

Use Node.js 22.23.4 or newer compatible with Astro 7, npm and Python 3.12. We tested on Node 26 and Python 3.12. Model access is never required.

```sh
npm ci
npm run dev
```

Build with `npm run build` and serve the resulting `dist/` directory, or run `npm run preview`. Cloudflare Workers serves static assets only. The hostname in wrangler.jsonc belongs to this project. Replace it before deploying your own copy.

## Reproduce the results

```sh
npm run verify
npm run offline
```

The first command verifies the answer keys and permutations, recomputes policy results, rebuilds the JSON data sets in a temporary directory, compares them with the committed app data and runs the cost simulator tests. Use `npm run data` to regenerate the app data after intentional edits.

The second command creates `offline/AI-Decision-Lab-offline.zip`. Extract it and open `index.html`. The app and methods page work from disk with no network. GitHub and other external links still require internet access.

Optional Chromium tests after the offline build:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install playwright==1.66.1
python -m playwright install chromium
python tests/site.py
python tests/offline.py
```

## Interpretation

The examples are generated data. The returned model choices were captured during inference. The lab replays what the models returned, including errors. No real request was dispatched to an endpoint selected by the simulator. The costs people enter are hypothetical. The two routes in the prompt exercise were selected after an earlier failure. Other configurations behaved differently. The model panels use different readouts and sample sizes, so they cannot support a cross-provider leaderboard.

Created by [Jose Antonio Nuevo](https://josenuevo.dev) with AI-assisted implementation and testing. See also [UI Contract Lab](https://ui-lab.josenuevo.dev/).
