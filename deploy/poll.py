"""Only deploy a verified push to the canonical repository's dev ref."""
import json
import re
import subprocess
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = 'kaistusc/wiki-v2'
URL = 'https://github.com/' + REPO + '.git'


def api(path):
    request = urllib.request.Request(
        f'https://api.github.com/repos/{REPO}/actions/{path}',
        headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'kai-dev-deploy'})
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


def poll():
    if (ROOT/'paused').exists():
        return
    head = subprocess.check_output(
        ['git', 'ls-remote', '--exit-code', URL, 'refs/heads/dev'],
        text=True, timeout=30).split()[0]
    if not re.fullmatch('[0-9a-f]{40}', head):
        raise ValueError('Invalid commit')
    if (ROOT/'status/current').read_text().strip() == head:
        return
    data = api(f'workflows/dev.yml/runs?branch=dev&event=push&head_sha={head}&per_page=1')
    for run in data['workflow_runs']:
        if (run['head_sha'] != head or run['head_branch'] != 'dev'
                or run['event'] != 'push' or run['head_repository']['full_name'] != REPO
                or run['status'] != 'in_progress'):
            return
        key = f"{run['id']}-{run['run_attempt']}"
        if (ROOT/'attempt').exists() and (ROOT/'attempt').read_text() == key:
            return
        jobs = api(f"runs/{run['id']}/attempts/{run['run_attempt']}/jobs")['jobs']
        if not any(j['name'] == 'verify' and j['conclusion'] == 'success'
                   and j['head_sha'] == head for j in jobs):
            return
        (ROOT/'attempt').write_text(key)
        subprocess.run(['bash', ROOT/'release.sh', head], check=True)


if __name__ == '__main__':
    poll()
