"""Preserve Flow records outside public pages. Publish only the two reviewed discussions."""
import html
import json
import re
import sys
from html.parser import HTMLParser

from legacy_source import rows, transaction

# Topic 3182 is a test. The other two are a meeting-video report and department rules.
BOARDS = {3456: 3457, 4181: 4182}
TOPICS = {3182: 3183, **BOARDS}


class Post(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ('p', 'li', 'br', 'div', 'tr', 'h1', 'h2', 'h3', 'h4'):
            self.parts.append('\n')
        if tag == 'li':
            self.parts.append('• ')
        if tag == 'a':
            url = dict(attrs).get('href') or ''
            if url.startswith(('https://', 'http://')):
                self.parts.append(url + ' ')

    def handle_data(self, data):
        self.parts.append(data)


def stage():
    data = rows("""w.workflow_page_id,hex(r.rev_id),hex(t.tree_parent_id),
        r.rev_mod_state,r.rev_flags,hex(r.rev_content)""",
        """flow_revision r JOIN flow_tree_revision t ON r.rev_id=t.tree_rev_id
        JOIN flow_tree_node n ON n.tree_descendant_id=r.rev_type_id
        JOIN flow_workflow w ON w.workflow_id=n.tree_ancestor_id
        WHERE w.workflow_type='topic' ORDER BY r.rev_id""")
    for row in data:
        row[5] = bytes.fromhex(row[5]).decode("utf-8")
    if len(data) != 7 or any(row[3] for row in data):
        raise ValueError('Unreviewed or moderated discussion')
    for board, topic in TOPICS.items():
        posts = [r for r in data if r[0] == board]
        if len(posts) != (3 if board == 3182 else 2) or posts[0][2] is not None:
            raise ValueError('Unexpected Flow structure')
        body = ''
        if board in BOARDS:
            post = Post()
            post.feed(posts[1][5])
            post.close()
            text = re.sub(r'\n{3,}', '\n\n', ''.join(post.parts)).strip()
            if not text or 'html' not in posts[1][4]:
                raise ValueError('Missing reply')
            body = posts[0][5] + '\n\n' + text
            yield board, body, '<div style="white-space:pre-wrap">' + html.escape(body) + '</div>', json.dumps(posts)
        yield topic, None, None, json.dumps(posts)


if __name__ == '__main__':
    transaction(sys.stdout, 'pid int PRIMARY KEY, body text, rendered text, posts jsonb', list(stage()), """
CREATE TABLE IF NOT EXISTS mw_flow_archive(
 id int PRIMARY KEY, content text, render text, published boolean, posts jsonb NOT NULL
);
REVOKE ALL ON mw_flow_archive FROM PUBLIC;
LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE reviewed ON COMMIT DROP AS
 SELECT p.id,p.content,p.render,p."isPublished",s.posts,s.body,s.rendered
 FROM stage s JOIN mw_preview_page m ON m.original=s.pid JOIN pages p ON p.id=m.target
 WHERE p.content LIKE '~~~text%{"flow-workflow":"%"}%~~~'
 AND NOT EXISTS(SELECT FROM mw_flow_archive a WHERE a.id=p.id)
 AND NOT EXISTS(SELECT FROM "pageHistory" h WHERE h."pageId"=p.id
 AND NOT EXISTS(SELECT FROM mw_preview_revision v WHERE v.target=h.id));
INSERT INTO mw_flow_archive SELECT id,content,render,"isPublished",posts FROM reviewed;
UPDATE pages p SET content=coalesce(r.body,''),render=coalesce(r.rendered,''),
 "isPublished"=p."isPublished" AND r.body IS NOT NULL
 FROM reviewed r WHERE p.id=r.id;
SELECT count(*) AS archived,count(body) AS discussions FROM reviewed;
""")
