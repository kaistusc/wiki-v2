'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  categoryBranch,
  categoryHref,
  categoryIndex,
  categoryName,
  validCategory,
  type PageInfo,
} from '@/lib/organization';
import { saveDocument } from '@/lib/wiki';

import Link from './WikiLink';

export default function Subcategories({ parent, pages }: { parent: string; pages: PageInfo[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState('');
  const index = categoryIndex(pages);
  const children = index.find((c) => c.name === parent)?.children ?? [];
  const name = categoryName(input);
  const existing = index.find((c) => c.name === name);
  const cycle = !!name && categoryBranch(index, name).has(parent);
  const problem = cycle
    ? '현재 분류나 그 상위 분류를 하위 분류로 만들 수 없습니다.'
    : existing?.description
      ? '이미 있는 분류입니다. 해당 분류를 편집해 상위 분류를 추가하세요.'
      : input && !validCategory(name)
        ? '유효한 분류 이름을 입력하세요.'
        : '';
  function reset() {
    setInput('');
    setDescription('');
    setError('');
    setOpen(false);
  }
  async function create() {
    if (busy || !name || problem) return;
    setBusy(true);
    setError('');
    try {
      const res = await saveDocument('분류:' + name, '', description.trim(), {
        organization: { space: false, categories: [parent] },
      });
      if ('error' in res) return setError(res.error ?? '하위 분류를 만들지 못했습니다.');
      if ('conflict' in res)
        return setError('같은 주소에 문서가 있습니다. 다른 이름을 입력하세요.');
      setCreated(name);
      reset();
      router.refresh();
    } catch {
      setError('하위 분류를 만들지 못했습니다. 로그인과 문서 생성 권한을 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wiki-category-section">
      <div className="wiki-category-heading">
        <h2>하위 분류</h2>
        {!open && (
          <button
            type="button"
            className="wiki-section-action"
            onClick={() => {
              setCreated('');
              setOpen(true);
            }}
          >
            하위 분류 만들기
          </button>
        )}
      </div>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
          className="wiki-category-form space-y-3"
        >
          <p>
            상위 분류　<strong>{parent}</strong>
          </p>
          <label className="block">
            하위 분류 이름
            <input
              autoFocus
              required
              disabled={busy}
              maxLength={60}
              className="mt-1 block w-full rounded border border-slate-300 bg-white p-2"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setError('');
              }}
              placeholder="분류 이름만 입력하세요"
            />
          </label>
          {problem && (
            <p role="alert" className="text-red-700">
              {problem}{' '}
              {existing?.description && (
                <Link
                  className="text-[#0745ad] underline"
                  href={'/docs/' + existing.description.path + '?mode=edit'}
                >
                  분류 편집
                </Link>
              )}
            </p>
          )}
          <label className="block">
            분류 설명 (선택)
            <textarea
              disabled={busy}
              rows={2}
              className="mt-1 block w-full rounded border border-slate-300 bg-white p-2"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" disabled={busy} onClick={reset}>
              취소
            </button>
            <button
              disabled={busy || !!problem || !name}
              className="rounded bg-[#0745ad] px-4 py-2 text-white disabled:opacity-50"
            >
              {busy ? '만드는 중…' : '만들기'}
            </button>
          </div>
        </form>
      )}
      {created && (
        <p role="status" className="text-sm text-green-800">
          ‘{created}’ 하위 분류를 만들었습니다.{' '}
          <Link className="underline" href={categoryHref(created, pages)}>
            열기 →
          </Link>
        </p>
      )}
      {!children.length && !open && !created && <p>현재 이 분류에는 하위 분류가 없습니다.</p>}
      {!!children.length && (
        <>
          <p>이 분류에는 다음 하위 분류 {children.length}개가 있습니다.</p>
          <ul className="wiki-category-list">
            {children.map((n) => (
              <li key={n}>
                <Link href={categoryHref(n, pages)}>{n}</Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
