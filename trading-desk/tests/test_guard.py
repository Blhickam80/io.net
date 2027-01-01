import importlib.util
from pathlib import Path
import unittest

DESK = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("guard", DESK / ".claude/hooks/guard.py")
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)

BLOCK = [
    "echo x > risk/a.rs", "rm -rf risk", "sed -i s/1/2/ risk/a.rs", "cp a.rs risk/", "mv risk old",
    "python3 -c \"open('risk/a.rs','w')\"", "cat risk/a.rs && rm risk/a.rs", "git checkout HEAD~1 -- risk",
    "cat a | tee risk/a.rs", "cat .env", "python3 -c \"print(open('.env').read())\"", "cp secrets/key /tmp",
    "grep -r key ./secrets",
]
ALLOW = [
    "cat risk/a.rs", "cd risk && cargo test 2>&1 | tail -5", "git diff risk/", "git add risk && git commit -m 'x'",
    "python3 backtests/run.py data/ETH.csv 1 2026-11-01", "mkdir risk-draft", "cat .env.example", "ls",
]


class Guard(unittest.TestCase):
    def test_blocks(self):
        for c in BLOCK:
            with self.subTest(c):
                self.assertIsNotNone(guard.blocked(c, DESK))

    def test_allows(self):
        for c in ALLOW:
            with self.subTest(c):
                self.assertIsNone(guard.blocked(c, DESK))

    def test_from_repo_top(self):
        self.assertIsNotNone(guard.blocked("rm trading-desk/risk/a.rs", DESK.parent))
        self.assertIsNone(guard.blocked("python3 x.py --note 'low risk offer'", DESK.parent))

    def test_inside_risk(self):
        self.assertIsNotNone(guard.blocked("rm a.rs", DESK / "risk"))


if __name__ == "__main__":
    unittest.main()
