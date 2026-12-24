'use client';
import { basePath } from '@/lib/siteMode';
import { useState } from 'react';
export default function UploadVersion({ root }: { root?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(data: FormData) {
    setBusy(true);
    try {
      const result = await fetch(basePath + '/api/upload', { method: 'POST', body: data });
      if (!result.ok) throw new Error();
      const { id } = await result.json();
      window.location.assign(basePath + '/files/' + id);
    } catch {
      setError('파일을 올리지 못했습니다. 권한과 파일을 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="my-4">
      <summary className="cursor-pointer text-[#0645ad]">
        {root ? '새 버전 올리기' : '새 파일 올리기'}
      </summary>
      <form action={(data) => void submit(data)} className="my-3 flex flex-wrap gap-3">
        {root && <input type="hidden" name="root" value={root} />}
        <input type="file" required name="file" />
        <input
          name="message"
          className="wiki-cat-search"
          placeholder="파일 설명 또는 변경 사항"
          maxLength={200}
        />
        <button disabled={busy} className="wiki-save">
          {busy ? '올리는 중…' : '업로드'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
