'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { slugify } from '@/lib/parseMarkdown';
import { templateTitle, type TemplatePage } from '@/lib/templateSyntax';
import {
  designParameters,
  labelText,
  kinds,
  outline,
  subtreeEnd,
  moveBranch,
  positions,
  types,
  serializeDesign,
  type Design,
  type Field,
} from '@/lib/visualTemplate';

import DocumentList from './DocumentList';
import ParameterButton from './ParameterButton';
import { DesignPreview, RichField } from './TemplateFields';
import Link from './WikiLink';

function field(kind: Field['kind'], label: string, id: string, body = ''): Field {
  return {
    kind,
    label,
    id,
    body,
    fixed: kind === '구역 제목' || !!body,
    required: false,
    hide: true,
  };
}
function preset(type: Design['type']): Design {
  const fields: Field[] = [field('제목', '제목', 'heading')];
  if (type === '정보상자')
    fields.push(
      field('이미지', '로고 또는 사진', 'image'),
      field('구역 제목', '기본 정보', 'section', '기본 정보'),
      field('일반 항목', '이름', 'name'),
      field('일반 항목', '관련 문서', 'links')
    );
  if (type === '안내상자') fields.push(field('본문', '안내 내용', 'notice'));
  if (type === '둘러보기') {
    fields[0].fixed = true;
    fields.push({ ...field('일반 항목', '관련 문서', 'links'), fixed: true, documentList: true });
  }
  if (type === '자유 서식') fields.splice(0, 1, field('본문', '내용', 'content'));
  return {
    type,
    description: '',
    position: type === '정보상자' ? '오른쪽' : '전체 너비',
    fields,
  };
}
type Props = {
  pages: TemplatePage[];
  initialTitle: string;
  initial?: Design;
  onDraft?: (design: Design) => void;
  showSource?: (design: Design) => void;
  onSave: (source: string) => Promise<void>;
};
export default function TemplateBuilder({
  pages,
  initialTitle,
  initial,
  onSave,
  showSource,
  onDraft,
}: Props) {
  const [name, setName] = useState(templateTitle(initialTitle).slice(2));
  const [drafts, setDrafts] = useState(() =>
    types.map((t) => (initial?.type === t ? initial : preset(t)))
  );
  const [index, setIndex] = useState(initial ? types.indexOf(initial.type) : 0);
  const d = drafts[index];
  const reportDraft = useEffectEvent((design: Design) => onDraft?.(design));
  useEffect(() => {
    reportDraft(d);
  }, [d]);
  const [open, setOpen] = useState<string | undefined>(d.fields[0]?.id);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState<Field['kind']>('일반 항목');
  const title = initial ? initialTitle : templateTitle(name);
  const path = slugify(title);
  const duplicate =
    !initial &&
    pages.find(
      (p) => p.path === path || (p.title.startsWith('틀:') && templateTitle(p.title) === title)
    );
  const tree = outline(d.fields);
  const labelInput = useRef<HTMLInputElement>(null);
  const parameterNames = [...designParameters(d).keys()];
  const problem =
    path === '틀:' || /[{}|<>/]/.test(name)
      ? '유효한 틀 이름을 입력하세요.'
      : !d.fields.length
        ? '구성 요소를 추가하세요.'
        : d.fields.some((f) => !f.hideLabel && !f.label.trim())
          ? '항목 이름을 모두 입력하세요.'
          : d.fields.some((f, i) => !tree[i].group && f.fixed && !f.body.trim())
            ? '고정 항목의 내용을 입력하세요.'
            : '';
  function update(patch: Partial<Design>) {
    setDrafts((old) => old.map((v, i) => (index === i ? { ...v, ...patch } : v)));
  }
  function change(id: string, patch: Partial<Field>) {
    setDrafts((old) =>
      old.map((v, i) =>
        index === i
          ? { ...v, fields: v.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }
          : v
      )
    );
  }
  function move(from: number, to: number) {
    update({ fields: moveBranch(d.fields, from, to) });
  }
  function duplicateBranch(i: number) {
    const end = subtreeEnd(d.fields, i);
    const copies = d.fields
      .slice(i, end)
      .map((f, j) => ({ ...f, id: crypto.randomUUID(), label: j ? f.label : f.label + ' 복사' }));
    const fields = d.fields.slice();
    fields.splice(end, 0, ...copies);
    update({ fields });
    setOpen(copies[0].id);
  }
  function add(f: Field, at = d.fields.length) {
    const fields = d.fields.slice();
    fields.splice(at, 0, f);
    update({ fields });
    setOpen(f.id);
  }
  async function save() {
    if (problem || busy || saving) return;
    setSaving(true);
    try {
      await onSave('# ' + title + '\n' + serializeDesign(d));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="vt-ui">
      <header className="vt-bar">
        {showSource ? (
          <div className="vt-tools">
            <button
              type="button"
              aria-pressed={false}
              disabled={busy || saving}
              onClick={() => showSource(d)}
            >
              마크다운 서식
            </button>
            <button type="button" aria-pressed={true}>
              시각 편집
            </button>
          </div>
        ) : (
          <h1>{initial ? '틀 편집' : '새 틀 만들기'}</h1>
        )}
        <Link href="/templates">틀 모아보기</Link>
      </header>
      <div className="vt-grid">
        <div className="min-w-0">
          <label>
            틀 이름
            <input
              disabled={!!initial}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예시 · 학부 총학생회 선거"
            />
          </label>
          <label>
            사용 안내
            <input
              value={d.description}
              onChange={(e) => update({ description: e.target.value })}
              placeholder="이 틀을 언제 사용하는지 설명해 주세요."
            />
          </label>
          {!initial && (
            <div className="vt-tools">
              {types.map((t, i) => (
                <button
                  disabled={busy}
                  key={t}
                  aria-pressed={index === i}
                  onClick={() => {
                    setIndex(i);
                    setOpen(drafts[i].fields[0]?.id);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          <fieldset className="vt-layout">
            <legend>틀 배치</legend>
            <div className="vt-tools">
              {positions.map((position) => (
                <button
                  type="button"
                  key={position}
                  aria-pressed={d.position === position}
                  onClick={() => update({ position })}
                >
                  <svg
                    aria-hidden="true"
                    width="28"
                    height="20"
                    viewBox="0 0 28 20"
                    fill="none"
                    stroke="currentColor"
                  >
                    <rect x="1" y="1" width="26" height="18" rx="2" />
                    {position === '전체 너비' ? (
                      <>
                        <path d="M4 5h20M4 8h14" />
                        <rect x="4" y="11" width="20" height="5" fill="currentColor" />
                      </>
                    ) : (
                      <>
                        <path d="M4 5h10M4 9h10M4 13h7" />
                        <rect x="17" y="4" width="7" height="12" fill="currentColor" />
                      </>
                    )}
                  </svg>
                  {position === '전체 너비' ? '본문 전체 너비' : '본문 오른쪽'}
                </button>
              ))}
            </div>
          </fieldset>
          {tree.some((row) => row.group) && (
            <fieldset className="vt-layout">
              <legend>제목과 항목 배경</legend>
              <div className="vt-tools vt-tones">
                <button
                  type="button"
                  aria-pressed={!d.dark}
                  onClick={() => update({ dark: false })}
                >
                  회색 · 검은 글씨
                </button>
                <button
                  type="button"
                  aria-pressed={!!d.dark}
                  onClick={() => update({ dark: true })}
                >
                  진한 회색 · 흰 글씨
                </button>
              </div>
            </fieldset>
          )}
          <h3>구성 요소</h3>
          <p>
            항목 이름이나 내용에서 바꿀 부분을 선택하고 매개변수를 넣으세요. 같은 이름은 한 번만
            입력합니다.
          </p>
          {d.fields.map((f, i) => {
            const { depth, group } = tree[i];
            const end = subtreeEnd(d.fields, i);
            let prev = i - 1;
            while (prev >= 0 && tree[prev].depth > depth) prev--;
            return (
              <section
                key={d.type + '-' + f.id}
                className="vt-card vt-branch"
                style={{ marginInlineStart: Math.min(depth * 18, 72) }}
                data-child={depth > 0}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/x-wiki-field')) e.preventDefault();
                }}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData('application/x-wiki-field');
                  if (id) {
                    e.preventDefault();
                    move(
                      d.fields.findIndex((v) => v.id === id),
                      i
                    );
                  }
                }}
              >
                <div className="vt-tools">
                  <span
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('application/x-wiki-field', f.id)}
                    className="cursor-grab"
                    title="끌어서 이동"
                  >
                    ⠿
                  </span>
                  <button
                    className="vt-expand"
                    disabled={busy}
                    aria-expanded={open === f.id}
                    onClick={() => setOpen(open === f.id ? undefined : f.id)}
                  >
                    {f.hideLabel
                      ? labelText(f.body).slice(0, 30) || '내용만 표시'
                      : labelText(f.label) || f.kind}{' '}
                    <small>
                      {group ? '상위 항목' : depth ? '하위 항목' : f.kind} ·{' '}
                      {f.fixed ? '고정' : '문서별'}
                      {f.documentList && ' · 문서 리스트'}
                    </small>
                  </button>
                  <button
                    aria-label="위로"
                    disabled={tree[prev]?.depth !== depth}
                    onClick={() => move(i, prev)}
                  >
                    ↑
                  </button>
                  <button
                    aria-label="아래로"
                    disabled={tree[end]?.depth !== depth}
                    onClick={() => move(i, end)}
                  >
                    ↓
                  </button>
                  <button disabled={busy} onClick={() => duplicateBranch(i)}>
                    복제
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          f.label +
                            (group
                              ? ' 및 하위 항목 ' + (end - i - 1) + '개를 삭제할까요?'
                              : ' 항목을 삭제할까요?')
                        )
                      )
                        update({ fields: d.fields.filter((_, j) => j < i || j >= end) });
                    }}
                  >
                    삭제
                  </button>
                </div>
                {f.kind === '일반 항목' && (
                  <button
                    className="vt-add-child"
                    type="button"
                    disabled={busy || f.hideLabel}
                    onClick={() =>
                      add(
                        {
                          ...field('일반 항목', '새 하위 항목', crypto.randomUUID()),
                          depth: depth + 1,
                          fixed: f.fixed,
                          documentList: f.documentList,
                        },
                        end
                      )
                    }
                  >
                    ＋ 하위 항목 추가
                  </button>
                )}
                {open === f.id && (
                  <>
                    <div className="vt-tools">
                      <label>
                        종류
                        <select
                          disabled={depth > 0 || group || f.documentList || f.hideLabel}
                          value={f.kind}
                          onChange={(e) => change(f.id, { kind: e.target.value as Field['kind'] })}
                        >
                          {kinds.map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </label>
                      {f.kind !== '일반 항목' && (
                        <label className="flex-1">
                          입력란 이름
                          <input
                            ref={labelInput}
                            value={f.label}
                            onChange={(e) => change(f.id, { label: e.target.value })}
                          />
                        </label>
                      )}
                    </div>
                    {f.kind !== '일반 항목' && (
                      <div className="vt-tools">
                        <ParameterButton
                          target="입력란 이름"
                          names={parameterNames}
                          insert={(token) => {
                            const input = labelInput.current;
                            if (!input) return;
                            input.setRangeText(
                              token,
                              input.selectionStart ?? 0,
                              input.selectionEnd ?? 0,
                              'end'
                            );
                            change(f.id, { label: input.value });
                            input.focus();
                          }}
                        />
                      </div>
                    )}
                    {f.kind === '일반 항목' && (
                      <section aria-label="항목 이름 편집">
                        <div className="vt-tools">
                          <label>
                            셀 내용
                            <select
                              disabled={busy}
                              value={f.documentList ? 'list' : 'text'}
                              onChange={(e) => {
                                if (
                                  f.body &&
                                  !window.confirm(
                                    '셀 형식을 바꾸면 기존 내용이 지워집니다. 계속할까요?'
                                  )
                                )
                                  return;
                                change(f.id, { documentList: e.target.value === 'list', body: '' });
                              }}
                            >
                              <option value="text">자유 입력</option>
                              <option value="list">문서 리스트</option>
                            </select>
                          </label>
                          {!group && (
                            <label>
                              <input
                                type="checkbox"
                                checked={!!f.hideLabel}
                                onChange={(e) => change(f.id, { hideLabel: e.target.checked })}
                              />{' '}
                              항목 이름 숨기기
                            </label>
                          )}
                        </div>
                        {!f.hideLabel && (
                          <>
                            <h4 className="font-bold">항목 이름</h4>
                            <RichField
                              isLabel
                              parameterNames={parameterNames}
                              value={f.label}
                              change={(label) => change(f.id, { label })}
                              pages={pages}
                              busy={busy}
                              setBusy={setBusy}
                            />
                          </>
                        )}
                      </section>
                    )}
                    <div className="vt-tools">
                      <button
                        aria-pressed={!f.fixed}
                        onClick={() => change(f.id, { fixed: false })}
                      >
                        문서마다 입력
                      </button>
                      <button aria-pressed={f.fixed} onClick={() => change(f.id, { fixed: true })}>
                        공통 내용 사용
                      </button>
                    </div>
                    {!f.fixed && f.body.includes('{{{') && (
                      <p>
                        문서에서 내용을 직접 입력하면 매개변수가 있는 기본 내용 전체를 대체합니다.
                        형식을 유지하려면 ‘공통 내용 사용’을 선택하세요.
                      </p>
                    )}
                    {group && <p>내용을 비워 두면 항목 이름이 하위 행 전체에 걸쳐 표시됩니다.</p>}
                    <p>{f.fixed ? '모든 문서에 표시할 내용' : '기본 내용 (선택)'}</p>
                    {f.documentList ? (
                      <DocumentList
                        pages={pages}
                        value={f.body}
                        change={(body) => change(f.id, { body })}
                      />
                    ) : (
                      <RichField
                        parameterNames={parameterNames}
                        value={f.body}
                        change={(body) => change(f.id, { body })}
                        pages={pages}
                        busy={busy}
                        setBusy={setBusy}
                      />
                    )}
                    {!f.fixed && (
                      <div className="vt-tools">
                        <label>
                          <input
                            type="checkbox"
                            checked={f.required}
                            onChange={(e) => change(f.id, { required: e.target.checked })}
                          />{' '}
                          필수 입력
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={f.hide}
                            onChange={(e) => change(f.id, { hide: e.target.checked })}
                          />{' '}
                          비어 있으면 숨기기
                        </label>
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}
          <div className="vt-tools">
            <select
              aria-label="추가할 구성 요소"
              value={adding}
              onChange={(e) => setAdding(e.target.value as Field['kind'])}
            >
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <button
              disabled={busy}
              onClick={() =>
                add({
                  ...field(adding, adding, crypto.randomUUID()),
                  ...(d.type === '둘러보기' && adding === '일반 항목'
                    ? { fixed: true, documentList: true }
                    : {}),
                })
              }
            >
              ＋ 구성 요소 추가
            </button>
          </div>
        </div>
        <aside>
          <h3>미리보기</h3>
          <p>빈 곳에는 입력할 항목 이름이 표시됩니다.</p>
          <DesignPreview design={d} pages={pages} />
        </aside>
      </div>
      <footer className="vt-bar">
        <span role="status">
          {problem}
          {duplicate && (
            <Link target="_blank" rel="noopener noreferrer" href={'/docs/' + duplicate.path}>
              {' '}
              기존 문서 보기 ↗
            </Link>
          )}
        </span>
        <button
          className="vt-primary"
          disabled={!!problem || busy || saving}
          onClick={() => void save()}
        >
          {saving ? '저장 중…' : initial ? '변경사항 저장' : '틀 만들기'}
        </button>
      </footer>
    </div>
  );
}
