"""List the edit protection of the old wiki as "page id<TAB>direct|cascade"."""
import json
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API = 'https://student.kaist.ac.kr/w/api.php?'


def select(pages: list[dict]) -> list[tuple[int, str]]:
    found = []
    for page in pages:
        rules = [r for r in page['protection'] if r['type'] == 'edit']
        if page['ns'] == 6 or not rules:
            continue
        if any((r['level'], r['expiry']) != ('sysop', 'infinity') for r in rules):
            raise ValueError(f"Unexpected protection on page {page['pageid']}")
        # A cascading rule names the page it comes from. The sandbox page protected some by accident.
        if any('source' not in r for r in rules):
            found.append((page['pageid'], 'direct'))
        elif any(r['source'] != '테스트' for r in rules):
            found.append((page['pageid'], 'cascade'))
    return found


def call(**params):
    url = API + urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, **params})
    with urlopen(Request(url, headers={'User-Agent': 'wiki-qa/1.0'}), timeout=60) as response:
        result = json.load(response)
    if 'query' not in result and 'error' in result:
        sys.exit(f"API error {result['error']['code']}")
    time.sleep(.3)
    return result


def fetch() -> list[dict]:
    pages = []
    for ns in call(meta='siteinfo', siprop='namespaces')['query']['namespaces'].values():
        more = {}
        while ns['id'] >= 0:
            result = call(generator='allpages', gapnamespace=ns['id'], gaplimit=500,
                          prop='info', inprop='protection', **more)
            pages += result.get('query', {}).get('pages', [])
            if 'continue' not in result:
                break
            more = result['continue']
    return pages


def check():
    edit = {'type': 'edit', 'level': 'sysop', 'expiry': 'infinity'}
    agenda = {**edit, 'source': '학부총학생회:회의/안건지'}
    trial = {**edit, 'source': '테스트'}
    pages = [
        {'pageid': 1, 'ns': 100, 'protection': [edit, {**edit, 'type': 'move'}, agenda]},
        {'pageid': 2, 'ns': 100, 'protection': [agenda]},
        {'pageid': 3, 'ns': 10, 'protection': [trial]},
        {'pageid': 4, 'ns': 10, 'protection': [trial, agenda]},
        {'pageid': 5, 'ns': 6, 'protection': [edit]},
    ]
    assert select(pages) == [(1, 'direct'), (2, 'cascade'), (4, 'cascade')]
    print('ok')


if __name__ == '__main__':
    if '--check' in sys.argv:
        check()
    else:
        for number, kind in sorted(select(fetch())):
            print(number, kind, sep='\t')
