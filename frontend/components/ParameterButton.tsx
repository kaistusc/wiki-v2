'use client';

import { useRef, useState } from 'react';

export default function ParameterButton({
  target,
  names,
  insert,
}: {
  target: string;
  names: string[];
  insert: (token: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [fallback, setFallback] = useState('');
  const key = name.trim();
  const valid = !!key && !/[{}|=]/.test(key) && !/[{}|]/.test(fallback);
  function apply() {
    if (!valid) return;
    dialog.current?.close();
    insert('{{{' + key + (fallback ? '|' + fallback : '') + '}}}');
  }
  return (
    <>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setName('');
          setFallback('');
          dialog.current?.showModal();
        }}
      >
        ＋ {target}에 매개변수 넣기
      </button>
      <dialog
        className="vt-ui m-auto w-[28rem] max-w-[92vw] shadow-xl backdrop:bg-black/40"
        ref={dialog}
        aria-label={target + '에 매개변수 넣기'}
      >
        <header className="vt-bar">
          <h2>{target}에 매개변수 넣기</h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            취소
          </button>
        </header>
        <p>같은 이름을 쓰면 한 번 입력한 값이 모든 위치에 들어갑니다.</p>
        {names.length > 0 && (
          <div className="vt-tools">
            {names.map((n) => (
              <button type="button" key={n} onClick={() => setName(n)}>
                {n}
              </button>
            ))}
          </div>
        )}
        <label>
          매개변수 이름
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예시 · 기수"
          />
        </label>
        <label>
          기본값 (선택)
          <input
            value={fallback}
            onChange={(e) => setFallback(e.target.value)}
            placeholder="값을 생략했을 때 표시할 내용"
          />
        </label>
        {key && !valid && (
          <p role="alert">중괄호와 세로줄은 사용할 수 없습니다. 이름에서 등호도 제외하세요.</p>
        )}
        <footer className="vt-bar">
          <button className="vt-primary" type="button" disabled={!valid} onClick={apply}>
            넣기
          </button>
        </footer>
      </dialog>
    </>
  );
}
