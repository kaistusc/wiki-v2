'use client';
import { basePath } from '@/lib/siteMode';
import { useState } from 'react';

import { saveDocument } from '@/lib/wiki';

export default function Alias({ id }: { id: number }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const result = await saveDocument(name.trim(), '', '#넘겨주기 [[wiki:' + id + ']]', {});
      if ('path' in result) window.location.assign(basePath + '/docs/' + result.path);
      else
        setError('error' in result ? (result.error ?? '저장 실패') : '이미 사용 중인 이름입니다.');
    } catch {
      setError('넘겨주기 문서를 만들 수 없습니다.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <label>
        새 별칭{' '}
        <input
          className="wiki-cat-search"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button className="wiki-section-action" disabled={busy || !name.trim()}>
        넘겨주기 만들기
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
