#!/usr/bin/env python3
"""
Check that the generated files of the repository are in sync with their sources.

Some files must never be edited by hand, they are generated from YAML/Jinja
templates (see CONTRIBUTING.md, "Generated files"). This script runs every
generator and compares the result with the files in the working tree.

The working tree is always left as it was, unless --fix is given, in which
case the regenerated files are kept.

Usage:
    python3 tests/check_generated_files.py         # check (used by the CI)
    python3 tests/check_generated_files.py --fix   # regenerate the files
"""

import argparse
import difflib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# (generator script, files written by the generator)
GENERATORS = [
    (
        "auto_package/generate.py",
        ["package.json"],
    ),
    (
        "src/colibri/config/helpers/generate_config.py",
        ["src/colibri/config/config_declaration.ts"],
    ),
    (
        "src/colibri/config/helpers/generate_web.py",
        ["src/colibri/config/web_config.html", "src/colibri/config/config_web.ts"],
    ),
]

MAX_DIFF_LINES = 200


def read(path):
    return path.read_bytes() if path.exists() else None


def run_generators():
    for script, _ in GENERATORS:
        script_path = ROOT / script
        result = subprocess.run(
            [sys.executable, str(script_path)],
            cwd=script_path.parent,
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise RuntimeError(f"{script} failed:\n{result.stdout}{result.stderr}")


def print_diff(name, before, after):
    before_lines = (before or b"").decode("utf-8", errors="replace").splitlines(keepends=True)
    after_lines = (after or b"").decode("utf-8", errors="replace").splitlines(keepends=True)
    diff = list(difflib.unified_diff(before_lines, after_lines, f"a/{name}", f"b/{name} (generated)"))
    sys.stdout.writelines(diff[:MAX_DIFF_LINES])
    if len(diff) > MAX_DIFF_LINES:
        print(f"... ({len(diff) - MAX_DIFF_LINES} more lines)")
    print()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fix", action="store_true", help="keep the regenerated files")
    args = parser.parse_args()

    outputs = [ROOT / output for _, files in GENERATORS for output in files]
    original = {path: read(path) for path in outputs}

    try:
        run_generators()
        generated = {path: read(path) for path in outputs}
    except RuntimeError as error:
        print(error)
        generated = None
    finally:
        if not args.fix:
            for path, content in original.items():
                if content is not None:
                    path.write_bytes(content)

    if generated is None:
        return 1

    out_of_sync = [path for path in outputs if original[path] != generated[path]]

    if args.fix:
        for path in out_of_sync:
            print(f"Regenerated {path.relative_to(ROOT)}")
        return 0

    if not out_of_sync:
        print("All generated files are up to date.")
        return 0

    for path in out_of_sync:
        print_diff(path.relative_to(ROOT), original[path], generated[path])

    print("The following files do not match their generators:")
    for path in out_of_sync:
        print(f"  - {path.relative_to(ROOT)}")
    print()
    print("Do not edit them by hand. Change the sources (see CONTRIBUTING.md) and run:")
    print("  python3 tests/check_generated_files.py --fix")
    return 1


if __name__ == "__main__":
    sys.exit(main())
