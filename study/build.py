"""Rebuild or verify the three static bundles without any external dependencies."""

from pathlib import Path
import argparse
import subprocess
import sys
import tempfile
import json

root = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check", action="store_true", help="fail if bundled files need regeneration"
    )
    args = parser.parse_args()

    def run(*cmd):
        subprocess.run([sys.executable, "-B", *cmd], check=True, cwd=root)

    run("study/verify.py")
    with tempfile.TemporaryDirectory() as work:
        for module in ["routing", "bias", "ship"]:
            temp = Path(work) / (module + ".json")
            path = root / "src/data" / temp.name
            inputs = "study" if module == "bias" else "study/order-plus"
            run("study/tools/" + module + "_data.py", inputs, str(temp))
            compiled = (
                json.dumps(
                    json.loads(temp.read_text()),
                    ensure_ascii=False,
                    sort_keys=True,
                    separators=(",", ":"),
                )
                + "\n"
            )
            if args.check:
                if compiled != path.read_text():
                    raise SystemExit(f"Stale data: {path.name}")
            else:
                path.write_text(compiled)
            print("Checked" if args.check else "Built", path.name)


if __name__ == "__main__":
    main()
