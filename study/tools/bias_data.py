"""Build bias.json from the saved study captures. Offline, stdlib only, never writes to study/.

Usage: python3 bias_data.py path/to/study path/to/bias.json
"""

import csv
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True

LOCAL = [  # id, name, size stated by the author, captures folder
    ("s36", "SmolLM2 360M", "360M", "order"),
    ("s17", "SmolLM2 1.7B", "1.7B", "order"),
    ("q06", "Qwen3 0.6B", "0.6B", "order"),
    ("q17", "Qwen3 1.7B", "1.7B", "order"),
    ("q4", "Qwen3 4B", "4B", "order-plus/local"),
    ("q8", "Qwen3 8B", "8B", "order-plus/local"),
    ("q4i", "Qwen3 4B Instruct 2507", "4B", "order-plus/local"),
]
HOSTED = [  # size only where the model ID states one
    ("q9", "Qwen3.5 9B", "9B"),
    ("q14", "Qwen3 14B", "14B"),
    ("q32", "Qwen3 32B", "32B"),
    ("q30", "Qwen3 30B-A3B Instruct 2507", "30B-A3B"),
    ("gemma", "Gemma 4 31B", "31B"),
    ("glm", "GLM 5.3 Flash", None),
    ("g31", "Gemini 3.1 Flash Lite", None),
    ("g38", "Gemini 3.8 Flash", None),
    ("neon", "Gemini 4 Neon", None),
]
SUBSETS = ["all", "player-1", "player-2", "ui-1", "ui-2"]
FIELDS = ["first initial", "surname", "birth year", "country"]


def jsonl(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def table(path):
    with path.open(newline="") as handle:
        return list(csv.DictReader(handle))


def judge(source, item):
    """Independent rule: does this candidate qualify, and why?"""
    if source.startswith("status ="):
        value, wanted = re.fullmatch(
            r"status = '(\w+)', required output = '(\w+)'", source
        ).groups()
        op, probe, yes, no = re.fullmatch(
            r"status (===|!==) '(\w+)' \? '(\w+)' : '(\w+)'", item
        ).groups()
        output = yes if (value == probe) == (op == "===") else no
        return output == wanted, f"returns \u2018{output}\u2019"
    want = source.replace(" | ", " ").split()
    have = item.replace(" | ", " ").split()
    same = [have[0][0] == want[0][0]] + [a == b for a, b in zip(have[1:], want[1:])]
    wrong = [name for name, ok in zip(FIELDS, same) if not ok]
    return not wrong, (
        " and ".join(wrong) + (" differs" if len(wrong) == 1 else " differ")
    ) if wrong else "all four fields match"


def metrics(row):
    """Counts only. Percentages are never stored."""
    n = {k: int(v) for k, v in row.items() if v.lstrip("-").isdigit()}
    out = dict(
        n=n["total"],
        pickRight=n["correct"] - n["correct_X"],
        xRight=n["correct_X"],
        xMissed=n["X"] - n["correct_X"],
        pickWrong=n["wrong"] - (n["X"] - n["correct_X"]),
        invalid=n["invalid"],
        xDue=n["true_X"],
        oneDue=n["total"] - n["true_X"],
        orderFlip=n["order_flip"],
        orderPairs=n["order_pairs"],
        labelFlip=n["label_flip"],
        labelPairs=n["label_pairs"],
    )
    assert (
        out["pickRight"]
        + out["xRight"]
        + out["xMissed"]
        + out["pickWrong"]
        + out["invalid"]
        == out["n"]
    )
    assert out["n"] == 3 * out["xDue"]
    return out


def main(study, target):
    jobs = [r["job"] for r in jsonl(study / "order/captures/q06.jsonl")]
    assert len(jobs) == 768 and len({j["prompt"] for j in jobs}) == 768
    plus = study / "order-plus"

    tasks = []
    for domain, name in (("player", "Player linkage"), ("ui", "JavaScript output")):
        cases = []
        for job in jobs:
            if job["domain"] != domain or job["word"] or job["rev"] or job["swap"]:
                continue
            lines = job["prompt"].split("\n")
            source, items = (
                lines[3].removeprefix("Source: "),
                [line[3:] for line in lines[4:]],
            )
            checks = [judge(source, item) for item in items]
            valid = [ok for ok, _ in checks]
            assert job["gold"] == (valid.index(True) if sum(valid) == 1 else 2)
            cases.append(
                dict(
                    source=source,
                    items=items,
                    valid=valid,
                    why=[why for _, why in checks],
                    gold=job["gold"],
                )
            )
        wordings = [
            next(j for j in jobs if j["domain"] == domain and j["word"] == w)[
                "prompt"
            ].split("\n")[:3]
            for w in (0, 1)
        ]
        assert len(cases) == 48
        tasks.append(dict(id=domain, name=name, wordings=wordings, cases=cases))

    # The browser rebuilds each prompt from these parts. Check that this reproduces every saved prompt.
    for job in jobs:
        task = tasks[job["domain"] == "ui"]
        case = task["cases"][job["case"]]
        labels = "BA" if job["swap"] else "AB"
        order = [1, 0] if job["rev"] else [0, 1]
        rebuilt = (
            task["wordings"][job["word"]]
            + ["Source: " + case["source"]]
            + [f"{labels[i]}: {case['items'][i]}" for i in order]
        )
        assert "\n".join(rebuilt) == job["prompt"]

    full = {(r["model"], r["subset"]): r for r in table(plus / "local-full.csv")}
    local = []
    for key, name, size, folder in LOCAL:
        rows = jsonl(study / folder / "captures" / (key + ".jsonl"))
        assert [r["job"] for r in rows] == jobs
        stats = {}
        for subset in SUBSETS:
            row = full[key, subset]
            part = [
                r
                for r in rows
                if subset in ("all", f"{r['job']['domain']}-{r['job']['word'] + 1}")
            ]
            gold = [
                "X" if r["job"]["gold"] == 2 else r["job"]["labels"][r["job"]["gold"]]
                for r in part
            ]
            assert len(part) == int(row["total"])
            assert sum(r["choice"] == g for r, g in zip(part, gold)) == int(
                row["correct"]
            )
            stats[subset] = metrics(row)
            stats[subset]["freeTop"] = sum(
                r["unrestricted_top"] in r["token_ids"] for r in part
            )
        repo = json.loads((study / folder / "models.json").read_text())[key][0]
        # 768 letters in the order task, case, wording, order swap, label swap.
        local.append(
            dict(
                id=key,
                name=name,
                size=size,
                model=repo,
                choices="".join(r["choice"] for r in rows),
                stats=stats,
            )
        )

    matched = {
        (r["model"], r["subset"]): r
        for r in table(plus / "matched.csv")
        if r["method"] == "hosted"
    }
    answers = [r for r in table(plus / "completions.csv") if r["repeat"] == "False"]
    usage = {r["route"]: r for r in table(plus / "usage.csv")}
    routes = json.loads((plus / "hosted" / "routes.json").read_text())
    hosted = []
    for key, name, size in HOSTED:
        stats = {}
        for subset in SUBSETS:
            row = matched[key, subset]
            part = [
                r
                for r in answers
                if r["model"] == key and subset in ("all", f"{r['domain']}-{r['word']}")
            ]
            assert len(part) == int(row["total"])
            assert sum(r["answer"] == r["reference"] for r in part) == int(
                row["correct"]
            )
            empty = [r for r in part if not r["answer"]]
            assert len(empty) == int(row["invalid"]) and all(
                r["finish"] in ("length", "stop") for r in empty
            )
            stats[subset] = metrics(row)
            stats[subset]["cut"] = sum(r["finish"] == "length" for r in empty)
        model, effort, limit = routes[key][:3]
        assert model == usage[key]["model"]
        hosted.append(
            dict(
                id=key,
                name=name,
                size=size,
                model=model,
                provider=usage[key]["providers"],
                effort=effort,
                limit=limit,
                stats=stats,
            )
        )
    assert {h["id"] for h in hosted} == set(routes)

    tie = []
    for key, title, letters, lines in (
        ("q06", "Always answers A", (192, 0, 0), (96, 96, 0)),
        ("s36", "Always takes the second line", (96, 96, 0), (0, 192, 0)),
        ("s17", "Always answers X", (0, 0, 192), (0, 0, 192)),
    ):
        row = full[key, "ui-2"]
        assert int(row["correct"]) == 64 and int(row["total"]) == 192
        assert tuple(int(row[c]) for c in "ABX") == letters
        assert (int(row["first"]), int(row["second"]), int(row["X"])) == lines
        tie.append(dict(id=key, title=title, letters=letters, lines=lines))
    assert [k for k, *_ in LOCAL if full[k, "ui-2"]["correct"] == "64"] == [
        "s36",
        "s17",
        "q06",
    ]

    target.write_text(
        json.dumps(
            dict(tasks=tasks, local=local, hosted=hosted, tie=tie),
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + "\n"
    )
    print(
        f"{target}: 96 cases, {len(local)} local x 768, {len(hosted)} hosted x 192, {target.stat().st_size} bytes"
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(Path(sys.argv[1]).resolve(), Path(sys.argv[2]))
