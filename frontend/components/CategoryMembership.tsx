'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { matchingDocuments } from '@/lib/documentLink';
import {
  categoryBranch,
  categoryIndex,
  organization,
  pageCategory,
  type PageInfo,
} from '@/lib/organization';
import { changeMembership } from '@/lib/wiki';

import CategoryPicker from './CategoryPicker';
import Link from './WikiLink';

function useMembership() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(page: PageInfo, add: string[], remove: string[], done: () => void) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await changeMembership(page.id, page.path, add, remove);
      if (result.error) {
        setError(result.error);
        return;
      }
      done();
      router.refresh();
    } catch {
      setError('분류를 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, save };
}

export function EditCategories({
  page,
  pages,
  close,
}: {
  page: PageInfo;
  pages: PageInfo[];
  close: () => void;
}) {
  const original = organization(page.tags).categories;
  const category = pageCategory(page.title);
  const index = categoryIndex(pages);
  const [selected, setSelected] = useState(original);
  const { busy, error, save } = useMembership();
  const excluded = categoryBranch(index, category);
  for (const n of selected) excluded.add(n);
  const add = selected.filter((n) => !original.includes(n));
  const remove = original.filter((n) => !selected.includes(n));
  return (
    <fieldset disabled={busy} className="wiki-inline-categories">
      <ul className="wiki-category-links">
        {selected.map((n) => (
          <li key={n}>
            {n}{' '}
            <button
              type="button"
              className="wiki-section-action wiki-remove"
              aria-label={n + ' 분류 제거'}
              onClick={() => setSelected(selected.filter((s) => s !== n))}
            >
              제거
            </button>
          </li>
        ))}
      </ul>
      <CategoryPicker
        names={index.map((c) => c.name)}
        excluded={excluded}
        parent={!!category}
        select={(n) => setSelected([...selected, n])}
      />
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <div className="wiki-cat-actions">
        <button className="wiki-section-action" onClick={close}>
          취소
        </button>
        <button
          disabled={!add.length && !remove.length}
          className="wiki-save"
          onClick={() => void save(page, add, remove, close)}
        >
          {busy ? '저장 중…' : category ? '상위 분류 저장' : '분류 저장'}
        </button>
      </div>
    </fieldset>
  );
}

export function CategoryMembers({ name, pages }: { name: string; pages: PageInfo[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const router = useRouter();
  const [selected, setSelected] = useState<number[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [composing, setComposing] = useState(false);
  const busy = progress !== null;
  const docs = pages.filter((p) => !pageCategory(p.title));
  const members = docs.filter((p) => organization(p.tags).categories.includes(name));
  const ids = new Set(members.map((p) => p.id));
  const candidates = docs.filter((p) => !ids.has(p.id));
  const available = matchingDocuments(candidates, query, composing);
  const chosen = new Set(selected);
  const pending = candidates.filter((p) => chosen.has(p.id));
  const allChecked = available.length > 0 && available.every((p) => chosen.has(p.id));
  const shown = matchingDocuments(members, filter).sort((a, b) =>
    a.title.localeCompare(b.title, 'ko', { numeric: true })
  );
  async function assign() {
    if (!pending.length || busy) return;
    setErrors([]);
    setNotice('');
    setProgress(0);
    const failed: number[] = [];
    const problems: string[] = [];
    for (const page of pending) {
      try {
        const result = await changeMembership(page.id, page.path, [name], []);
        if (result.error) {
          failed.push(page.id);
          problems.push(page.title + ' — ' + result.error);
        }
      } catch {
        failed.push(page.id);
        problems.push(page.title + ' — 저장하지 못했습니다.');
      }
      setProgress((p) => Number(p) + 1);
    }
    setSelected(failed);
    setErrors(problems);
    setProgress(null);
    setQuery('');
    setNotice(pending.length - failed.length + '개 문서에 분류를 지정했습니다.');
    if (!failed.length) setOpen(false);
    router.refresh();
  }
  return (
    <section className="wiki-category-section">
      <div className="wiki-category-heading">
        <h2>분류에 속한 문서</h2>
        <button
          className="wiki-section-action"
          aria-expanded={open}
          disabled={busy}
          onClick={() => {
            setOpen(!open);
            setErrors([]);
            setNotice('');
            setSelected([]);
            setQuery('');
          }}
        >
          {open ? '닫기' : '문서 추가'}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {open && (
        <fieldset disabled={busy} className="wiki-category-form space-y-2">
          <label className="block">
            ‘{name}’ 분류에 추가할 문서 검색
            <input
              type="search"
              autoFocus
              placeholder="문서 이름 또는 경로 일부 입력"
              className="wiki-cat-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(e) => {
                setQuery(e.currentTarget.value);
                setComposing(false);
              }}
            />
          </label>
          <div className="wiki-cat-actions">
            <label>
              <input
                type="checkbox"
                checked={allChecked}
                disabled={!available.length}
                onChange={() =>
                  setSelected(
                    allChecked
                      ? selected.filter((id) => !available.some((p) => p.id === id))
                      : [...new Set([...selected, ...available.map((p) => p.id)])]
                  )
                }
              />{' '}
              검색 결과 전체 선택 ({available.length}개)
            </label>
            {!!selected.length && (
              <button className="wiki-section-action" onClick={() => setSelected([])}>
                모두 해제
              </button>
            )}
          </div>
          <div className="wiki-doc-options">
            {available.map((p) => (
              <label key={p.id}>
                <input
                  type="checkbox"
                  checked={chosen.has(p.id)}
                  onChange={() =>
                    setSelected(
                      chosen.has(p.id) ? selected.filter((id) => id !== p.id) : [...selected, p.id]
                    )
                  }
                />
                <span>
                  {p.title} <small>/{p.path}</small>
                </span>
              </label>
            ))}
            {!available.length && <p className="p-2">추가할 문서가 없습니다.</p>}
          </div>
          {errors.length > 0 && (
            <ul role="alert" className="text-red-700">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
          <div className="wiki-cat-actions">
            <button disabled={!pending.length} className="wiki-save" onClick={() => void assign()}>
              {busy
                ? '지정 중 ' + progress + ' / ' + pending.length
                : pending.length + '개 문서에 분류 지정'}
            </button>
            <span className="text-xs" role="status">
              검색어를 바꿔도 선택은 유지됩니다.
            </span>
          </div>
        </fieldset>
      )}
      {members.length > 6 && (
        <input
          type="search"
          aria-label="소속 문서 검색"
          className="w-full rounded border border-slate-300 px-3 py-2"
          placeholder="이 분류에서 문서 찾기"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {shown.length ? (
        <>
          <p>
            {filter
              ? '검색 결과 ' + shown.length + '개'
              : '이 분류에는 다음 문서 ' + shown.length + '개가 있습니다.'}
          </p>
          <ul className="wiki-category-list">
            {shown.map((p) => (
              <li key={p.id}>
                <Link title={'/' + p.path} href={'/docs/' + p.path}>
                  {p.title}
                </Link>
                {p.path.includes('/') && (
                  <span className="ml-1 text-xs text-[#54595d]">
                    ({p.path.slice(0, p.path.lastIndexOf('/'))})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>{members.length ? '검색 결과가 없습니다.' : '현재 이 분류에 속한 문서가 없습니다.'}</p>
      )}
    </section>
  );
}
