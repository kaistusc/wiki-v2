"""Fetch only the canonical dev ref. The server's Dockerfile runs all checks."""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
URL = 'https://github.com/kaistusc/wiki-v2.git'


def poll():
    if (ROOT / 'paused').exists():
        return
    head = subprocess.check_output(
        ['git', 'ls-remote', '--exit-code', URL, 'refs/heads/dev'],
        text=True, timeout=30).split()[0]
    if not re.fullmatch('[0-9a-f]{40}', head):
        raise ValueError('Invalid commit')
    if (ROOT / 'status/current').read_text().strip() == head:
        return
    failed = ROOT / 'failed'
    attempts = failed.read_text().splitlines() if failed.exists() else []
    if attempts.count(head) >= 3:
        return
    try:
        subprocess.run(['bash', ROOT / 'release.sh', head], check=True)
    except subprocess.CalledProcessError:
        failed.write_text((head + '\n') * (attempts.count(head) + 1))
        raise
    failed.unlink(missing_ok=True)


if __name__ == '__main__':
    poll()
