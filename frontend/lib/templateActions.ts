import { escapeHtml } from './escapeHtml';

export function templateActions(
  title: string,
  path: string,
  visual: boolean,
  permissions: { canEdit: boolean; canDelete: boolean }
) {
  const base = '/docs/' + path.split('/').map(encodeURIComponent).join('/');
  const actions = [
    ['v', '틀 보기', '', true],
    ['d', '틀 삭제', 'delete', permissions.canDelete],
    [
      'e',
      visual ? '시각 편집 · 틀 원문' : '시각 편집 · 마크다운 편집',
      'edit',
      permissions.canEdit,
    ],
    ['h', '편집 역사', 'history', true],
  ] as const;
  const links = actions.map(([key, label, mode, allowed]) => {
    const hint = escapeHtml(title + ' · ' + label + (allowed ? '' : ' (권한 없음)'));
    const attrs = 'title="' + hint + '" aria-label="' + hint + '"';
    return allowed
      ? '<a ' +
          attrs +
          ' href="' +
          escapeHtml(base + (mode ? '?mode=' + mode : '')) +
          '">' +
          key +
          '</a>'
      : '<span ' + attrs + ' aria-disabled="true">' + key + '</span>';
  });
  return (
    '<span class="wiki-template-actions" role="group" aria-label="틀 관리">' +
    links.join('<span aria-hidden="true">·</span>') +
    '</span>'
  );
}

export function withTemplateActions(html: string, actions: string) {
  const box = html.trimEnd();
  const layout = box.match(/^<div class="vt-box (vt-side|vt-full)\b/)?.[1];
  if (layout && box.endsWith('</div>'))
    return '<div class="vt-frame ' + layout + '">' + box + actions + '</div>';
  return html + actions;
}
