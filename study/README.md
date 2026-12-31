# Offline evidence and data map

Run `python3 -B study/build.py --check` from the repository root. All analysis here uses the Python standard library. The browser only receives the generated files in src/data/. The Python verifier does not execute generated code. It recognises the limited expression grammar in the task and evaluates its conditions directly.

## Datasets

| Directory | Coverage | Use |
| --- | --- | --- |
| order/captures, order-plus/local/captures | 7 × 768 first-token scores | Bias and local arena |
| order-plus/hosted | 9 × 192 prompts, plus 16 exact repeats per route | Hosted arena |
| order-plus/routing, order-plus/json-mode | 24 cases × 4 presentations × 5 routes per format, plus controls | Policy simulator |
| order-plus/confirm | 96 different cases × 3 wordings × 3 output contracts × 2 routes, plus 332 retries | Challenge and prompt repair |
| order-plus/portability | Later short-prefix control, extra route and CSV transfer cases | Prompt repair and methods |
| order-plus/fx.jsonl | 3 additional routes × 96 cases × 2 wordings | Counterexamples in methods |

The discovery panel used different wording for different scenarios. The follow-up panel crossed each wording with the same cases. Keep the two separate. The hosted, local and fx clients also differ in settings and templates.

The snapshots are curated offline copies. Request order, case identity, the prompt and the observable reply or score are retained where relevant. Provider credentials, runtime configuration, request times and private machine paths are excluded. Captured local logits cover A/B/X only. The earlier hosted runs retain parsed answers, finish reasons and metadata. An empty parsed answer is unavailable for reinterpretation. The later follow-up retains the visible reply text. Request-level retries for technical errors without an answer are not included. The initial result and the retry after a format rejection are distinct rows in the follow-up.

## Scoring

- First-token experiments select the largest score for the listed letters, breaking ties in A/B/X order. A valid answer is guaranteed by this readout. A model may have preferred a different token in unrestricted generation.
- Hosted replies require normal termination and a valid response contract. In the follow-up the strict letter parser trims whitespace and accepts either case. The JSON parser accepts exactly one choice field with uppercase A, B or X. Recovery by guessing an alternative key is excluded from that score. A separate recount, `rejected()` in verify.py, reads the single value inside each original one-letter reply. It gives 45 correct before the short prefix and 42 after it for Qwen3.5 9B, and 86 and 90 for Gemini 3.1 Flash Lite, out of 96. It was added after the study and no other total uses it.
- Order and label flips compare candidate identities for pairs of valid outputs. X counts as a separate outcome. In the record and expression tasks, X is correct for both or neither. In routing, X is correct when no candidate qualifies or eligible candidates tie on price.
- The policy simulator counts a concrete wrong choice separately from a missing response. Rejected outputs, X and withheld actions all require review under its chosen assumptions. The manual baseline treats review as correct. Model costs, latency and implementation effort are excluded.
- Model route IDs and effective hosts describe the run. The same label may route differently on a later date. Replaying a captured output is different from generating it again.

## Checks and boundaries

The analysis verifies 96 fresh endpoint cases, the later prefix probe, the answer key for the original routing panel and the 115 combinations of protocol, configuration and task slice in the arena tables. The JSON bundle builders check the displayed results against the captured study tables. The observations are related simulations. The experiment cannot establish how a model interprets a phrase internally or how often a failure occurs in production.

Background on [selection bias in multiple choice](https://arxiv.org/abs/2309.03882) and [position bias in ranking](https://arxiv.org/abs/2507.17788). Checkpoint identifiers and revisions are in the two models.json files.
