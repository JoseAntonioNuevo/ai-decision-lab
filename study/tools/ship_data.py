"""Build ship.json from recorded routing outcomes.

Usage: python3 ship_data.py study/order-plus build-ship/ship.json

Every count is recomputed from the saved observations, then checked against
the published metrics.csv and consequences.csv. No inference, no network.
"""

import collections
import csv
import json
import sys
from pathlib import Path

N, SCENARIOS, PERMUTATIONS = 96, 24, 4
PANELS = {"text": "routing", "json": "json-mode"}
MODELS = {
    "g31": "Gemini 3.1 Flash Lite",
    "g38": "Gemini 3.8 Flash",
    "gemma": "Gemma 4 31B",
    "glm": "GLM 5.3 Flash",
    "q9": "Qwen3.5 9B",
}
POLICIES = ["initial", "eligibility", "reverse", "full", "rules"]
FIELDS = [
    "correct",
    "ineligible",
    "tie",
    "overpriced",
    "x_right",
    "x_missed",
    "invalid",
    "stopped_wrong",
    "stopped_right",
]


def table(path):
    with path.open(newline="") as f:
        return list(csv.DictReader(f))


def score(jobs, picks, policy):
    """Replay one policy over the 96 presentations. Pick 2 is X, None is invalid."""
    seen = {(j["case"], j["rev"], j["swap"]): p for j, p in zip(jobs, picks)}
    count, wrong_cases = collections.Counter(), set()
    for job, pick in zip(jobs, picks):
        case, rev, swap, gold = job["case"], job["rev"], job["swap"], job["gold"]
        if policy == "rules":
            pick = gold
        if pick is None:
            count["invalid"] += 1
            continue
        if pick == 2:
            count["x_right" if gold == 2 else "x_missed"] += 1
            continue
        acts = {
            "initial": True,
            "rules": True,
            "eligibility": pick in job["eligible"],
            "reverse": seen[case, 1 - rev, swap] == pick,
            "full": all(seen[case, a, b] == pick for a in (0, 1) for b in (0, 1)),
        }[policy]
        if not acts:
            count["stopped_right" if pick == gold else "stopped_wrong"] += 1
        elif pick == gold:
            count["correct"] += 1
        else:
            wrong_cases.add(case)
            count[
                "ineligible"
                if pick not in job["eligible"]
                else "tie"
                if gold == 2
                else "overpriced"
            ] += 1
    out = {f: count[f] for f in FIELDS}
    out["wrong"] = out["ineligible"] + out["tie"] + out["overpriced"]
    out["review"] = N - out["correct"] - out["wrong"]
    out["wrong_scenarios"] = len(wrong_cases)
    assert sum(out[f] for f in FIELDS) == N
    return out


def build(src):
    models = [dict(id=k, name=v, outputs={}) for k, v in MODELS.items()]
    consequences = {
        (r["route"], r["panel"]): r for r in table(src / "consequences.csv")
    }
    truth = None
    for panel, folder in PANELS.items():
        jobs = json.loads((src / folder / "jobs.json").read_text())[:N]
        assert not any(j["repeat"] for j in jobs)
        per_case = collections.Counter(j["case"] for j in jobs)
        assert len(per_case) == SCENARIOS and set(per_case.values()) == {PERMUTATIONS}
        kinds = collections.Counter(
            "unique" if j["gold"] != 2 else "tie" if j["eligible"] else "none"
            for j in jobs
        )
        assert truth in (None, kinds)
        truth = kinds
        observed = table(src / folder / "observations.csv")
        published = {
            (r["model"], r["policy"]): r for r in table(src / folder / "metrics.csv")
        }
        for model in models:
            rows = {int(r["index"]): r for r in observed if r["model"] == model["id"]}
            picks = [
                int(rows[i]["identity"]) if rows[i]["identity"] else None
                for i in range(N)
            ]
            scored = {p: score(jobs, picks, p) for p in POLICIES}
            for policy, got in scored.items():
                want = published[model["id"], policy]
                for f in ("correct", "ineligible", "tie", "overpriced"):
                    assert got[f] == int(want[f]), (model["id"], panel, policy, f)
                assert got["review"] == int(want["defer"])
            want, got = consequences[model["id"], panel], scored["initial"]
            for ours, theirs in dict(
                correct="selected",
                wrong="wrong",
                x_right="rightX",
                x_missed="missed",
                invalid="invalid",
                wrong_scenarios="cases_with_wrong",
            ).items():
                assert got[ours] == int(want[theirs]), (model["id"], panel, ours)
            model["outputs"][panel] = scored
    follow = next(
        r
        for r in table(src / "confirm/summary.csv")
        if (r["model"], r["phrase"], r["mode"], r["parser"])
        == ("g31", "1", "schema", "strict")
    )
    return dict(
        presentations=N,
        scenarios=SCENARIOS,
        permutations=PERMUTATIONS,
        truth=dict(truth),
        models=models,
        followup=dict(
            model="g31",
            output="json",
            scenarios=N,
            wrong=int(follow["wrong_action"]),
            invalid=int(follow["invalid"]),
        ),
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    Path(sys.argv[2]).write_text(json.dumps(build(Path(sys.argv[1])), indent=1) + "\n")
    print("wrote", sys.argv[2])
