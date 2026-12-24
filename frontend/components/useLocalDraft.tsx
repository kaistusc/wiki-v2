'use client';
import { basePath } from '@/lib/siteMode';

import { useEffect, useRef, useState } from 'react';

import type { Organization } from '@/lib/organization';

export type DraftControl = {
  version?: string;
  register: (callback: () => void) => void;
  selection?: Organization;
  apply: (version?: string, org?: Organization) => void;
};
type Data = { markdown: string; editMessage: string; isMinor: boolean };
type Saved = Data & { version?: string; selection?: Organization; time: number };

export function useLocalDraft(control: DraftControl, data: Data, restore: (data: Data) => void) {
  const [initial] = useState(data.markdown);
  const [pending, setPending] = useState<Saved>();
  const [notice, setNotice] = useState('');
  const [key, setKey] = useState('');
  const last = useRef<string | null>(null);
  const done = useRef(false);
  const { markdown, editMessage, isMinor } = data;
  const selection = control.selection;
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const session = await fetch(basePath + '/api/wiki/auth/session', {
          cache: 'no-store',
        }).then((r) => r.json());
        if (cancelled || !session.user?.id) return;
        const route = new URL(location.href);
        route.searchParams.delete('base');
        const name = 'wiki:draft:' + session.user.id + ':' + route.pathname + route.search;
        const text = localStorage.getItem(name);
        last.current = text;
        if (text) {
          const saved: Saved = JSON.parse(text);
          if (typeof saved.markdown === 'string' && Date.now() - saved.time < 7 * 86400000)
            setPending(saved);
          else {
            localStorage.removeItem(name);
            last.current = null;
          }
        }
        setKey(name);
      } catch {
        if (!cancelled) setNotice('이 브라우저에서는 임시 저장을 사용할 수 없습니다.');
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!key || pending) return;
    function remove() {
      if (localStorage.getItem(key) === last.current) localStorage.removeItem(key);
      last.current = null;
    }
    control.register(() => {
      done.current = true;
      try {
        remove();
      } catch {
        /* Storage may be disabled. */
      }
    });
    function flush() {
      if (done.current) return;
      try {
        if (localStorage.getItem(key) !== last.current) {
          setNotice('다른 탭에서 임시 저장본이 변경되어 자동 저장을 멈췄습니다.');
          return;
        }
        if (markdown === initial && !editMessage && !isMinor && !selection) {
          remove();
          setNotice('');
          return;
        }
        const text = JSON.stringify({
          markdown,
          editMessage,
          isMinor,
          version: control.version,
          selection,
          time: Date.now(),
        });
        localStorage.setItem(key, text);
        last.current = text;
        setNotice('이 브라우저에 임시 저장됨 · ' + new Date().toLocaleTimeString('ko-KR'));
      } catch {
        setNotice('임시 저장에 실패했습니다. 브라우저 저장 공간을 확인하세요.');
      }
    }
    const timer = setTimeout(flush, 1200);
    window.addEventListener('pagehide', flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
  }, [control, editMessage, initial, isMinor, key, markdown, pending, selection]);
  if (!pending)
    return notice ? (
      <p role="status" className="my-2 text-sm text-gray-600">
        {notice}
      </p>
    ) : null;
  return (
    <div className="my-3 border border-[#a2a9b1] bg-[#f8f9fa] p-2 text-sm">
      {new Date(pending.time).toLocaleString('ko-KR')} 임시 저장본이 있습니다.
      <button
        type="button"
        className="wiki-section-action"
        onClick={() => {
          if (markdown !== initial && !confirm('현재 입력한 내용을 임시 저장본으로 교체할까요?'))
            return;
          control.apply(pending.version, pending.selection);
          restore(pending);
          setPending(undefined);
        }}
      >
        불러오기
      </button>
      <button
        type="button"
        className="wiki-section-action"
        onClick={() => {
          if (localStorage.getItem(key) === last.current) localStorage.removeItem(key);
          last.current = null;
          setPending(undefined);
        }}
      >
        버리기
      </button>
    </div>
  );
}
