"""The 100% coverage gate on app/authz and app/rules under xdist (DL-100): its workers each make
a test database, so this lives in the integration tier, out of the database-free unit tier
(S4-C2, H2). The rest of the gate's tests are in tests/unit/test_strict_coverage_gate.py."""

import os
import subprocess
import sys
from pathlib import Path

from tests.conftest import BACKEND

# Covers password_policy.py only: identifiers.py and account_rank.py stay uncovered.
PARTIAL = "tests/unit/rules/test_password_policy.py"


def run_pytest(tmp_path: Path, *args: str) -> subprocess.CompletedProcess[str]:
    # A separate coverage data file, so this run never touches the outer run's.
    env = {**os.environ, "COVERAGE_FILE": str(tmp_path / ".coverage")}
    return subprocess.run(  # noqa: S603 -- fixed arguments: this interpreter running pytest
        [sys.executable, "-m", "pytest", "-p", "no:cacheprovider", "-q", "-n", "0", *args],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )


def test_under_xdist_the_controller_checks_the_combined_data(tmp_path: Path) -> None:
    """Two workers each cover part of the packages; only their combined data reaches 100%, and a
    subset below it still fails (DL-100)."""
    full = run_pytest(
        tmp_path, "tests/unit/rules", "tests/unit/authz", "--cov-fail-under=0", "-n", "2"
    )
    partial = run_pytest(tmp_path, PARTIAL, "--cov-fail-under=0", "-n", "2")

    assert full.returncode == 0, full.stdout
    assert partial.returncode == 1, partial.stdout
    assert "app/authz, app/rules must have 100% coverage" in partial.stdout
