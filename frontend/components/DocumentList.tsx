'use client';
import { useState } from 'react';

import { parseReference } from '@/lib/documentLink';
import type { TemplatePage } from '@/lib/templateSyntax';

import DocumentPicker from './DocumentPicker';

export default function DocumentList({
  pages,
  value,
  change,
}: {
  pages: TemplatePage[];
  value: string;
  change: (value: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const items = value ? value.split('\n') : [];
  function move(i: number, j: number) {
    const next = items.slice();
    next.splice(j, 0, ...next.splice(i, 1));
    change(next.join('\n'));
  }
  return (
    <div className="space-y-2">
      <p>문서 {items.length}개 · 표시할 때 가운데 점(·)으로 구분합니다.</p>
      <ol className="flex flex-wrap gap-2">
        {items.map((item, i) => {
          const label = item.startsWith('[[')
            ? parseReference(item.slice(2, -2)).label
            : item.slice(1, item.lastIndexOf('](')).replace(/\\(.)/g, '$1');
          return (
            <li
              key={i}
              className="flex items-center gap-1 rounded border border-gray-300 px-2 py-1"
            >
              <span className="break-all">{label}</span>
              <button
                type="button"
                aria-label={label + ' 앞으로'}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                ←
              </button>
              <button
                type="button"
                aria-label={label + ' 뒤로'}
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
              >
                →
              </button>
              <button
                type="button"
                aria-label={label + ' 삭제'}
                onClick={() => change(items.filter((_, j) => i !== j).join('\n'))}
              >
                ×
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => setPicking(true)}>
        ＋ 문서 추가
      </button>
      {picking && (
        <DocumentPicker
          pages={pages}
          listCount={items.length}
          close={(item) => {
            if (!item) setPicking(false);
            if (item) change([...items, item].join('\n'));
          }}
        />
      )}
    </div>
  );
}
