"""Build routing.json from the captured order-plus runs.

Usage: python3 routing_data.py <study/order-plus> <routing.json>

Reads recorded files only. Every prompt, answer key and total is recomputed and
checked against the study's own tables, so a mismatch stops the build.
"""

import csv
import json
import sys
from collections import Counter
from pathlib import Path

MODELS = {"q9": "Qwen3.5 9B", "g31": "Gemini 3.1 Flash Lite"}
WORDINGS = {
    "original": "JSON required.",
    "prefix": "Endpoint: JSON required.",
    "subject": "The endpoint must support JSON.",
}
CONTRACTS = {
    "letter": "Reply with exactly one letter A, B or X.",
    "json": "Return a JSON object with a single field choice, one of A, B or X.",
}
CONTRACTS["schema"] = CONTRACTS["json"]
MODES = {"letter": "letter", "json": "requested", "schema": "schema"}
PHRASES = {"original": 0, "subject": 1}
# Same object the study's API client sent as response_format.
SCHEMA = {
    "type": "object",
    "properties": {"choice": {"type": "string", "enum": ["A", "B", "X"]}},
    "required": ["choice"],
    "additionalProperties": False,
}
COUNTS = ["correct", "wrong", "rejected", "missed", "tie", "ineligible", "expensive"]


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def captures(path):
    rows = [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    end = rows.pop()
    assert end["finished"] and not end["stopped"], path
    found = {}
    for row in rows:
        if row.get("http") != 200 or "error" in row or row["route"] not in MODELS:
            continue
        key = row["route"], row["index"], row["repeat"]
        assert key not in found and row["finish"] == "stop", key
        found[key] = row["raw"]
    return found


def table(path):
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def pairs(text):
    try:
        return json.loads(text, object_pairs_hook=lambda items: items)
    except ValueError:
        return None


def parse(raw, contract):
    """The study's strict parser. An empty string means rejected."""
    text = raw.strip()
    if contract == "letter":
        return text.upper() if text.upper() in ("A", "B", "X") else ""
    value = pairs(text)
    return value[0][1] if value in [[("choice", c)] for c in "ABX"] else ""


def readable(raw):
    """A choice a person can read in a rejected reply. Never used for scoring."""
    text = raw.strip()
    if text.startswith("```") and text.endswith("```"):
        text = text[3:-3].strip().removeprefix("json").strip()
    if text.upper() in ("A", "B", "X"):
        return text.upper()
    value = pairs(text)
    if isinstance(value, list) and len(value) == 1 and isinstance(value[0], tuple):
        key, choice = value[0]
        if key in ("choice", "answer", "result", "endpoint") and choice in (
            "A",
            "B",
            "X",
        ):
            return choice
    return ""


def eligible(need, rows):
    region, tokens, latency = need
    return {
        "AB"[i]: price
        for i, (where, limit, p95, has_json, price) in enumerate(rows)
        if where == region and limit >= tokens and p95 <= latency and has_json
    }


def outcome(gold, options, choice):
    if not choice:
        return "rejected"
    if choice == gold:
        return "correct"
    if choice == "X":
        return "missed"
    if choice not in options:
        return "ineligible"
    return "tie" if gold == "X" else "expensive"


def total(outcomes):
    count = Counter(outcomes)
    row = {key: count[key] for key in COUNTS}
    row["wrong"] = sum(
        count[key] for key in ("missed", "tie", "ineligible", "expensive")
    )
    assert row["correct"] + row["wrong"] + row["rejected"] == 96
    return row


def build(source):
    jobs = load(source / "confirm/jobs.json")
    replies = captures(source / "confirm/attempts.jsonl")
    later_jobs = load(source / "portability/jobs.json")
    later = captures(source / "portability/attempts.jsonl")

    index = {(j["case"], j["mode"], j["phrase"]): (n, j) for n, j in enumerate(jobs)}
    later_index = {
        j["case"]: (n, j)
        for n, j in enumerate(later_jobs)
        if j["domain"] == "json" and j["variant"] == 2
    }
    assert len(index) == 864 and len(later_index) == 96

    first = index[0, "letter", 0][1]["prompt"].split("\n")[0]
    assert first.endswith(CONTRACTS["letter"])
    lead = first.removesuffix(CONTRACTS["letter"]).strip()

    cases = []
    for n in range(96):
        job = index[n, "letter", 0][1]
        _, request, *lines = job["prompt"].split("\n")
        options = eligible(job["requirements"], job["rows"])
        prices = list(options.values())
        gold = (
            "X"
            if not prices or len(set(prices)) < len(prices)
            else min(options, key=options.get)
        )
        assert gold == job["gold"] and len(lines) == 2
        cases.append(
            dict(
                need=job["requirements"],
                rows=job["rows"],
                gold=gold,
                request=request.removeprefix(WORDINGS["original"]).strip(),
                lines=lines,
            )
        )

    conditions = [
        dict(
            id=f"{wording}-{contract}",
            wording=wording,
            contract=contract,
            later=wording == "prefix",
        )
        for contract in MODES
        for wording in WORDINGS
        if contract == "letter" or wording != "prefix"
    ]
    captured, totals = {}, {}
    for model in MODELS:
        captured[model], totals[model] = {}, {}
        for condition in conditions:
            wording, contract = condition["wording"], condition["contract"]
            entries, before, after = [], [], []
            for n, case in enumerate(cases):
                if condition["later"]:
                    number, job = later_index[n]
                    source_replies = later
                else:
                    number, job = index[n, MODES[contract], PHRASES[wording]]
                    source_replies = replies
                shown = "\n".join(
                    [
                        f"{lead} {CONTRACTS[contract]}",
                        f"{WORDINGS[wording]} {case['request']}",
                        *case["lines"],
                    ]
                )
                assert shown == job["prompt"] and job["gold"] == case["gold"]
                options = eligible(case["need"], case["rows"])
                attempts = []
                for repeat in (0, 1):
                    raw = source_replies.get((model, number, repeat))
                    if raw is None:
                        continue
                    choice = parse(raw, contract)
                    attempts.append(
                        dict(
                            raw=raw,
                            choice=choice,
                            reads=choice or readable(raw),
                            outcome=outcome(case["gold"], options, choice),
                        )
                    )
                # A retry was recorded exactly when the first reply was rejected.
                assert len(attempts) == (1 if attempts[0]["choice"] else 2)
                entries.append(attempts)
                before.append(attempts[0]["outcome"])
                after.append(attempts[-1]["outcome"])
            captured[model][condition["id"]] = entries
            row = dict(
                first=total(before),
                retry=total(after) if "rejected" in before else None,
            )
            totals[model][condition["id"]] = row

    verify(source, conditions, totals)
    return dict(
        prompt=dict(lead=lead, wordings=WORDINGS, contracts=CONTRACTS, schema=SCHEMA),
        models=[dict(id=key, name=name) for key, name in MODELS.items()],
        conditions=conditions,
        cases=cases,
        replies=captured,
        totals=totals,
    )


def verify(source, conditions, totals):
    """Compare recomputed totals with the published study tables."""
    summary = {
        (r["model"], r["phrase"], r["mode"], r["parser"]): r
        for r in table(source / "confirm/summary.csv")
    }
    control = {
        r["model"]: r
        for r in table(source / "portability-results.csv")
        if r["domain"] == "json" and r["wording"] == "2"
    }
    for model, rows in totals.items():
        for condition in conditions:
            row = rows[condition["id"]]
            if condition["later"]:
                want = control[model]
                assert [
                    row["first"][k]
                    for k in (
                        "correct",
                        "rejected",
                        "missed",
                        "tie",
                        "ineligible",
                        "expensive",
                    )
                ] == [
                    int(want[k])
                    for k in (
                        "correct",
                        "invalid",
                        "false_X",
                        "tie",
                        "ineligible",
                        "overpriced",
                    )
                ]
                continue
            for name, policy in (("first", "strict"), ("retry", "retry")):
                got = row[name] or row["first"]
                want = summary[
                    model,
                    str(PHRASES[condition["wording"]]),
                    MODES[condition["contract"]],
                    policy,
                ]
                assert [
                    got[k]
                    for k in (
                        "correct",
                        "rejected",
                        "missed",
                        "tie",
                        "ineligible",
                        "expensive",
                    )
                ] == [
                    int(want[k])
                    for k in (
                        "correct",
                        "invalid",
                        "missed",
                        "tie",
                        "ineligible",
                        "expensive",
                    )
                ]


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    result = build(Path(sys.argv[1]))
    Path(sys.argv[2]).write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
