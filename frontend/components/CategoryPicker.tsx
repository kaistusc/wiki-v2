'use client';

import { useId, useState } from 'react';

import { documentMatches } from '@/lib/documentLink';
import { categoryName, validCategory } from '@/lib/organization';

export default function CategoryPicker({
  names,
  excluded,
  parent,
  select,
}: {
  names: string[];
  excluded: Set<string>;
  parent: boolean;
  select: (name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();

  const name = categoryName(query);
  const { matches } = documentMatches(
    names.filter((n) => !excluded.has(n)).map((title) => ({ title, path: title })),
    name,
    composing
  );
  const canAdd = !composing && validCategory(name) && !excluded.has(name) && !names.includes(name);
  const items = matches.map((m) => m.title);
  if (canAdd) items.push(name);
  function choose(n: string) {
    select(n);
    setQuery('');
    setActive(-1);
    setOpen(false);
  }
  function move(index: number) {
    setActive(index);
    document.getElementById(id + '-' + index)?.scrollIntoView({ block: 'nearest' });
  }
  return (
    <div className="relative max-w-lg">
      <input
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={id}
        aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
        aria-label={parent ? '상위 분류 검색' : '분류 검색'}
        placeholder={parent ? '상위 분류 이름 검색' : '분류 검색 또는 새 이름 입력'}
        className="w-full rounded border border-slate-300 bg-white px-3 py-2 focus:border-[#36c] focus:outline-none"
        maxLength={60}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(e) => {
          setQuery(e.currentTarget.value);
          setComposing(false);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || composing) return;
          if (e.key === 'Escape') {
            setOpen(false);
            setActive(-1);
            return;
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            if (items.length)
              move(
                e.key === 'ArrowDown'
                  ? Math.min(items.length - 1, active + 1)
                  : active <= 0
                    ? items.length - 1
                    : active - 1
              );
          }
          if (e.key === 'Enter' && open) {
            e.preventDefault();
            const chosen = items[active] ?? (name ? items[0] : undefined);
            if (chosen) choose(chosen);
          }
        }}
      />
      {open && (
        <div
          id={id}
          role="listbox"
          aria-label={parent ? '상위 분류 후보' : '분류 후보'}
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded border border-slate-300 bg-white py-1 shadow-lg"
        >
          {items.map((n, i) => (
            <button
              key={n}
              id={id + '-' + i}
              type="button"
              role="option"
              aria-selected={active === i}
              tabIndex={-1}
              className="block w-full break-all px-3 py-2 text-left text-[#0745ad] hover:bg-blue-50 aria-selected:bg-blue-100"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(n)}
            >
              {canAdd && n === name ? '＋ ‘' + n + '’ 새 분류 추가' : n}
            </button>
          ))}
          {!items.length && (
            <p className="px-3 py-2 text-slate-500">
              {!name
                ? '분류 이름을 입력해 새 분류를 추가하세요.'
                : '선택할 수 있는 분류가 없습니다.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
