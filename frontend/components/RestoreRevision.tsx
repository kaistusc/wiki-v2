'use client';
import { basePath } from '@/lib/siteMode';
import { useState } from 'react';

import { restoreRevision } from '@/lib/wiki';

export default function RestoreRevision({
  pageId,
  versionId,
  baseVersion,
}: {
  pageId: number;
  versionId: number;
  baseVersion: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function restore() {
    if (
      busy ||
      !confirm(
        '현재 제목과 분류를 유지하고 이 판의 본문을 새 편집으로 저장하시겠습니까? 기존 역사는 보존됩니다.'
      )
    )
      return;
    setBusy(true);
    try {
      const result = await restoreRevision(pageId, versionId, baseVersion);
      if (result.path) window.location.assign(basePath + '/docs/' + result.path + '?mode=history');
      else setError(result.error ?? '복원에 실패했습니다.');
    } catch {
      setError('복원 결과를 확인하지 못했습니다. 문서 역사를 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        id="restore"
        className="wiki-section-action"
        disabled={busy}
        onClick={() => void restore()}
      >
        {busy ? '복원 중…' : '이 판으로 본문 복원'}
      </button>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </>
  );
}
