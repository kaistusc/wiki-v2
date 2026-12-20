'use client';

import { useState } from 'react';

import { treeRoots, type TreeItem } from '@/lib/directory';

import Link from './WikiLink';

function Branch({
  item,
  index,
  kind,
  ancestors = [],
}: {
  item: TreeItem;
  index: Map<string, TreeItem>;
  kind: string;
  ancestors?: string[];
}) {
  const [open, setOpen] = useState(false);
  const expandable = item.children.length > 0 && !ancestors.includes(item.key);
  return (
    <li>
      <div className="wiki-tree-row">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={item.label + (open ? ' 접기' : ' 펼치기')}
            onClick={() => setOpen(!open)}
          >
            {open ? '▼' : '▶'}
          </button>
        ) : (
          <span aria-hidden="true">•</span>
        )}
        <Link href={item.href}>{item.label}</Link>
        {expandable && (
          <small>
            {' '}
            (하위 {kind} {item.children.length}개)
          </small>
        )}
      </div>
      {open && expandable && (
        <ul>
          {item.children.map((key) => {
            const child = index.get(key);
            return child ? (
              <Branch
                key={key}
                item={child}
                index={index}
                kind={kind}
                ancestors={[...ancestors, item.key]}
              />
            ) : null;
          })}
        </ul>
      )}
    </li>
  );
}

export default function WikiTree({
  items,
  kind,
  visible,
}: {
  items: TreeItem[];
  kind: string;
  visible?: string[];
}) {
  const index = new Map(items.map((item) => [item.key, item]));
  const roots = visible
    ? visible.map((key) => index.get(key)).filter((item) => !!item)
    : treeRoots(items);
  return (
    <ul className="wiki-category-tree">
      {roots.map((item) => (
        <Branch key={item.key} item={item} index={index} kind={kind} />
      ))}
    </ul>
  );
}
