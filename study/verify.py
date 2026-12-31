"""Recompute the evidence in the browser app. Pure Python, no live inference."""

from pathlib import Path
from collections import Counter
import csv
import json
import re
import sys

BASE = Path(__file__).resolve().parent
PLUS = BASE / "order-plus"


def load(p):
    return json.loads(p.read_text())


def lines(p):
    return [json.loads(row) for row in p.read_text().splitlines() if row.strip()]


def table(p):
    with p.open(newline="") as f:
        return list(csv.DictReader(f))


def key_for_prompt(text):
    """The hosted and local bias probes share the exact same test oracle."""
    src, a, b = text.splitlines()[-3:]
    src = src.removeprefix("Source: ")

    def eligible(option):
        if src.startswith("status ="):
            val, required = re.fullmatch(
                r"status = '(\w+)', required output = '(\w+)'", src
            ).groups()
            op, test, yes, no = re.fullmatch(
                r"status (===|!==) '(\w+)' \? '(\w+)' : '(\w+)'", option
            ).groups()
            return (yes if (val == test) == (op == "===") else no) == required
        i, last, year, country = src.replace(" | ", " ").split()
        first, surname, y, c = option.replace(" | ", " ").split()
        return first[0] == i[0] and (last, year, country) == (surname, y, c)

    ans = [x[0] for x in (a, b) if eligible(x[3:])]
    return ans[0] if len(ans) == 1 else "X"


def verify_arena(items, expected):
    indexed = {}
    for job, answer in items:
        truth = key_for_prompt(job["prompt"])
        assert truth == ("X" if job["gold"] == 2 else job["labels"][job["gold"]])
        position = job["domain"], job["word"], job["case"], job["rev"], job["swap"]
        assert position not in indexed
        indexed[position] = (
            None
            if not answer
            else (2 if answer == "X" else job["labels"].index(answer))
        )
    assert len(items) == int(expected["total"]) == len(indexed)
    assert sum(a == key_for_prompt(j["prompt"]) for j, a in items) == int(
        expected["correct"]
    )
    assert sum(v is not None for v in indexed.values()) == int(expected["valid"])
    for axis in ["order", "label"]:
        pairs = flips = 0
        for (domain, word, i, r, s), pick in indexed.items():
            r2, s2 = (1 - r, s) if axis == "order" else (r, 1 - s)
            other = indexed[domain, word, i, r2, s2]
            if None not in [pick, other]:
                pairs += 1
                flips += int(pick != other)
        assert pairs == 2 * int(expected[axis + "_pairs"])
        assert flips == 2 * int(expected[axis + "_flip"])


def arena():
    local = {}
    for folder in (BASE / "order", PLUS / "local"):
        for name in load(folder / "models.json"):
            rows = lines(folder / "captures" / (name + ".jsonl"))
            assert len(rows) == 768
            results = {}
            for r in rows:
                assert "ABX"[r["logits"].index(max(r["logits"]))] == r["choice"]
                results[r["job"]["prompt"]] = (r["job"], r["choice"])
            assert len(results) == 768
            local[name] = results
    assert len(local) == 7
    jobs = load(PLUS / "hosted/jobs.json")[:192]
    hosted = lines(PLUS / "hosted/attempts.jsonl")[:-1]
    assert len(hosted) == 9 * 208
    for name in ("local-full.csv", "matched.csv"):
        for ref in table(PLUS / name):
            k = ref["model"]
            if ref["method"] == "local":
                choices = (
                    list(local[k].values())
                    if name == "local-full.csv"
                    else [local[k][j["prompt"]] for j in jobs]
                )
            else:
                answers = {
                    r["index"]: r["answer"].upper() if r["finish"] == "stop" else ""
                    for r in hosted
                    if r["route"] == k
                }
                choices = [(j, answers[n]) for n, j in enumerate(jobs)]
            part = ref["subset"]
            verify_arena(
                [
                    (j, c)
                    for j, c in choices
                    if part == "all" or part == j["domain"] + "-" + str(j["word"] + 1)
                ],
                ref,
            )
    print("Verified the answer keys and order/label flips in 115 arena slices.")


def route_key(job):
    """Compute eligible choices and the unique minimum, in original record coordinates."""
    req = job["prompt"].splitlines()[1]
    region = re.search(r"\b(US|EU|APAC)\b", req)[1]
    cap = int(re.search(r"(\d+)k", req)[1])
    latency = int(re.search(r"(\d+) ms", req)[1])
    costs = {
        i: r[4]
        for i, r in enumerate(job["rows"])
        if r[0] == region and r[1] >= cap and r[2] <= latency and r[3]
    }
    return sorted(costs), 2 if not costs or len(set(costs.values())) < len(
        costs
    ) else min(costs, key=costs.get)


def routing():
    for panel in ("routing", "json-mode"):
        folder = PLUS / panel
        jobs = load(folder / "jobs.json")
        assert len(jobs) == 120
        for job in jobs:
            assert route_key(job) == (job["eligible"], job["gold"])
        records = {
            (r["route"], r["index"]): r for r in lines(folder / "attempts.jsonl")[:-1]
        }
        observed = table(folder / "observations.csv")
        assert len(records) == len(observed) == 600
        for row in observed:
            n = int(row["index"])
            r = records[row["model"], n]
            a = r["answer"].upper() if r["finish"] == "stop" else ""
            assert row["identity"] == (
                "" if not a else "2" if a == "X" else str(jobs[n]["labels"].index(a))
            )
    print(
        "Verified both 24-case routing panels and their 1,200 outputs, including controls."
    )


def confirm():
    jobs = load(PLUS / "confirm/jobs.json")
    assert len(jobs) == 864
    for j in jobs:
        gold = route_key(j)[1]
        assert "ABX"[gold] == j["gold"]
    saved = {
        (r["route"], r["index"], r["repeat"]): r
        for r in lines(PLUS / "confirm/attempts.jsonl")[:-1]
    }
    assert len(saved) == 2060
    for k, target in [("g31", 46), ("q9", 96)]:
        for ph in [0, 1, 2]:
            group = [
                i
                for i, j in enumerate(jobs)
                if j["mode"] == "letter" and j["phrase"] == ph
            ]
            assert len({jobs[i]["case"] for i in group}) == 96
            invalid = [
                i
                for i in group
                if saved[k, i, 0]["raw"].strip().upper() not in ("A", "B", "X")
            ]
            assert len(invalid) == (target if ph == 0 else 0)
            assert all(
                saved[k, i, 1]["raw"].strip().upper() not in ("A", "B", "X")
                for i in invalid
            )
    print(
        "Verified the follow-up reference labels, paired letter failures and 142 failed retries."
    )


def external():
    jobs = load(PLUS / "confirm/jobs.json")
    later = load(PLUS / "portability/jobs.json")
    attempts = lines(PLUS / "portability/attempts.jsonl")[:-1]
    controls = lines(PLUS / "fx.jsonl")
    assert len(attempts) == 912 and len(controls) == 576
    scoped = {(j["case"], j["phrase"]): j for j in jobs if j["mode"] == "letter"}
    for ref in table(PLUS / "portability-results.csv"):
        model, phrase = ref["model"], int(ref["wording"])
        if "/" in model:
            pairs = [
                (jobs[a["index"]], a["raw"])
                for a in controls
                if a["reported"] == model and jobs[a["index"]]["phrase"] == phrase
            ]
        elif ref["domain"] == "json":
            pairs = [
                (later[a["index"]], a["raw"])
                for a in attempts
                if a["route"] == model
                and later[a["index"]]["variant"] == phrase
                and later[a["index"]]["domain"] == "json"
            ]
        else:
            continue
        assert len(pairs) == 96 and len(set(j["case"] for j, _ in pairs)) == 96
        for j, _ in pairs:
            src = scoped[j["case"], min(phrase, 1)]
            assert src["gold"] == j["gold"]
            assert (
                src["prompt"].split(" Region must")[1]
                == j["prompt"].split(" Region must")[1]
            )
        assert int(ref["correct"]) == sum(
            raw.strip().upper() == j["gold"] for j, raw in pairs
        )
        assert int(ref["invalid"]) == sum(
            raw.strip().upper() not in ("A", "B", "X") for _, raw in pairs
        )
    print(
        "Verified the short prefix and the later model controls on the same endpoint cases."
    )


def choice_inside(raw):
    """Read a bare letter, or the only value of a one-key JSON object. Anything else is None."""
    text = raw.strip()
    try:
        parsed = json.loads(text)
    except ValueError:
        parsed = text
    if isinstance(parsed, dict):
        parsed = next(iter(parsed.values())) if len(parsed) == 1 else None
    choice = str(parsed).strip().upper()
    return choice if choice in ("A", "B", "X") else None


def rejected():
    """Recount the original one-letter replies by what they chose, then compare the short prefix."""
    jobs = load(PLUS / "confirm/jobs.json")
    later = load(PLUS / "portability/jobs.json")
    gold = {j["case"]: j["gold"] for j in jobs}
    assert Counter(gold.values()) == {"A": 32, "B": 32, "X": 32}
    # route: strict before, choice inside before, after the prefix, lost, gained, unreadable
    published = {"q9": (0, 45, 42, 5, 2, 0), "g31": (45, 86, 90, 0, 4, 2)}
    for route, expected in published.items():
        before = {
            jobs[r["index"]]["case"]: r["raw"]
            for r in lines(PLUS / "confirm/attempts.jsonl")[:-1]
            if r["route"] == route
            and r["repeat"] == 0
            and (jobs[r["index"]]["phrase"], jobs[r["index"]]["mode"]) == (0, "letter")
        }
        after = {
            later[r["index"]]["case"]: r["raw"].strip().upper()
            for r in lines(PLUS / "portability/attempts.jsonl")[:-1]
            if r["route"] == route
            and r["repeat"] == 0
            and (later[r["index"]]["domain"], later[r["index"]]["variant"])
            == ("json", 2)
        }
        assert before.keys() == after.keys() == gold.keys() and len(gold) == 96
        strict = {c for c in gold if before[c].strip().upper() == gold[c]}
        inside = {c for c in gold if choice_inside(before[c]) == gold[c]}
        fixed = {c for c in gold if after[c] == gold[c]}
        unreadable = sum(choice_inside(raw) is None for raw in before.values())
        found = (
            len(strict),
            len(inside),
            len(fixed),
            len(inside - fixed),
            len(fixed - inside),
            unreadable,
        )
        assert found == expected, (route, found)
    print("Verified the choices inside rejected replies: 45 to 42 and 86 to 90 of 96.")


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Run without -O so assertions are enabled.")
    arena()
    routing()
    confirm()
    external()
    rejected()
