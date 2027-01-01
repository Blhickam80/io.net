"""Checks every shell command before it runs. Exit 2 = blocked.

Covers what the deny rules miss: scripts that open files themselves.
  risk/            look & test only, never change
  .env, secrets/   never touch
This reads the command's text, so a determined disguise can still get past it.
"""
import json, re, sys
from pathlib import Path

DESK = Path(__file__).resolve().parents[2]
KEYS = re.compile(r"(?<![\w.-])\.env(?![\w-])(?!\.example)|(?<![\w.-])secrets(?![\w.-])")
RISK = re.compile(r"(?<![\w.-])risk(?![\w.-])")
SAFE = re.compile(
    r"^(cd|ls|cat|head|tail|wc|grep|rg|diff|sha256sum|pwd|true"
    r"|git (status|diff|log|show|add|commit|push|ls-files)"
    r"|cargo (test|bench))(\s|$)")
WRITES = re.compile(r">|`|\$\(|<\(|--output")


def blocked(command, cwd):
    here = Path(cwd).resolve()
    in_desk = here == DESK or DESK in here.parents
    if not in_desk and DESK.name not in command:
        return None                                  # not about the desk
    if KEYS.search(command):
        return "secret keys are off limits"
    in_risk = here == DESK / "risk" or DESK / "risk" in here.parents
    if in_risk or RISK.search(command):
        text = re.sub(r"2>&1|2>\s*/dev/null", "", command)
        parts = [p.strip() for p in re.split(r"&&|\|\||[;|&\n]", text) if p.strip()]
        if WRITES.search(text) or not all(SAFE.match(p) for p in parts):
            return "risk/ is locked. Only reading & testing it is allowed"
    return None


if __name__ == "__main__":
    try:
        call = json.load(sys.stdin)
        reason = blocked(call["tool_input"]["command"], call["cwd"])
    except Exception as e:                           # broken guard = closed gate
        reason = f"guard could not read the command ({e!r})"
    if reason:
        print(f"BLOCKED by the trading desk wall: {reason}", file=sys.stderr)
        sys.exit(2)
