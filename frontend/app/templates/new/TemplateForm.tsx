'use client';

import { useMemo, useRef, useState } from 'react';
import { remark } from 'remark';
import gfm from 'remark-gfm';
import html from 'remark-html';

import { DocumentInsertButton } from '@/components/DocumentPicker';
import TemplateBuilder from '@/components/TemplateBuilder';
import Link from '@/components/WikiLink';
import { configureLinks } from '@/lib/configureLinks';
import { parseNavbox } from '@/lib/navbox';
import { renderDesign } from '@/lib/visualTemplate';
import { slugify } from '@/lib/parseMarkdown';
import { parameters, templateTitle } from '@/lib/templateSyntax';
import { editorToStorage } from '@/lib/wikiLinkTransform';

const presets = [
  { name: '안내 상자', body: '> **{{{제목|안내}}}**\n>\n> {{{내용|이 문서는 작성 중입니다.}}}' },
  {
    name: '정보 상자',
    body: '**{{{이름|프로젝트 이름}}}**\n\n- 담당자 · {{{담당자|미정}}}\n- 진행 상태 · {{{상태|준비 중}}}\n- 시작일 · {{{시작일|미정}}}',
  },
  {
    name: '관련 문서',
    body: '**함께 보기**\n\n- {{{문서1|첫 번째 문서}}}\n- {{{문서2|두 번째 문서}}}',
  },
  {
    name: '둘러보기',
    body: `:::둘러보기
제목: [[KAIST 학부 총학생회]] 조직도

- [[의결기구]]
  - [[학생총회]] · [[학생총투표]]
- 집행기구
  - [[총학생회장단]]
    - [[중앙집행위원회]]
    - [[상설위원회]]
      - [[학생복지위원회]] · [[행사준비위원회]]
:::`,
  },
  { name: '빈 서식', body: '' },
];
const renderer = remark().use(gfm).use(html, { sanitize: true });
const input =
  'w-full rounded-sm border border-[#72777d] bg-white p-2 font-normal focus:outline-[#36c]';
type Props = {
  pages: { id: number; path: string; title: string }[];
  initialTitle: string;
  onSave: (source: string) => Promise<void>;
};

export default function TemplateForm(props: Props) {
  const [source, setSource] = useState(true);
  return (
    <>
      <div className="vt-tools mb-4">
        <button aria-pressed={source} onClick={() => setSource(true)}>
          마크다운 서식
        </button>
        <button aria-pressed={!source} onClick={() => setSource(false)}>
          시각 편집
        </button>
      </div>
      <div hidden={source}>
        <TemplateBuilder {...props} />
      </div>
      <div hidden={!source}>
        <SourceForm {...props} />
      </div>
    </>
  );
}
function SourceForm({ pages, initialTitle, onSave }: Props) {
  const [name, setName] = useState(templateTitle(initialTitle).slice(2));
  const [preset, setPreset] = useState(0);
  const [drafts, setDrafts] = useState(presets.map((p) => p.body));
  const [examples, setExamples] = useState(new Map<string, string>());
  const [key, setKey] = useState('');
  const [fallback, setFallback] = useState('');
  const [saving, setSaving] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const body = drafts[preset];
  const setBody = (value: string) =>
    setDrafts((old) => old.map((s, i) => (i === preset ? value : s)));
  const title = templateTitle(name);
  const path = slugify(title);
  const existing = pages.find(
    (p) => p.path === path || (p.title.startsWith('틀:') && templateTitle(p.title) === title)
  );
  const fields = parameters(body);
  const invalid = name.trim() && (path === '틀:' || /[{}|<>/]/.test(name));
  const nav = useMemo(() => parseNavbox(body), [body]);
  const preview = useMemo(() => {
    const sample = body.replace(
      /\{\{\{([^{}|]+)(?:\|([^{}]*))?\}\}\}/g,
      (raw, k, d) => examples.get(k.trim()) || (d ?? raw)
    );
    const design = parseNavbox(sample).design;
    return design ? renderDesign(design) : renderer.processSync(sample).toString();
  }, [body, examples]);
  const usage =
    '{{' +
    (title.slice(2) || '틀 이름') +
    [...fields.keys()]
      .filter((k) => examples.get(k) || fields.get(k) === undefined)
      .map((k) => '|' + k + '=' + (examples.get(k) || ''))
      .join('') +
    '}}';
  function insert() {
    const el = editor.current;
    if (!el || !key.trim()) return;
    const token = '{{{' + key.trim() + (fallback ? '|' + fallback : '') + '}}}';
    const pos = el.selectionStart;
    setBody(body.slice(0, pos) + token + body.slice(el.selectionEnd));
    setKey('');
    setFallback('');
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos + token.length, pos + token.length);
    });
  }
  const disabled = !!(nav.error || saving || invalid || !name.trim() || !body.trim());
  async function save() {
    if (disabled) return;
    setSaving(true);
    try {
      await onSave(
        '# ' +
          title +
          '\n' +
          editorToStorage(body, new Map(pages.map((p) => [p.title, { id: p.id }])))
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="space-y-5 text-[#202122]"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#a2a9b1] pb-3">
        <h1 className="text-3xl font-semibold">새 틀 만들기</h1>
        <Link href="/templates" className="text-[#36c] hover:underline">
          틀 모아보기
        </Link>
      </header>
      <label className="block font-bold">
        틀 이름
        <span className="mt-2 flex max-w-lg">
          <span className="border border-r-0 border-[#72777d] bg-[#eaecf0] p-2">틀:</span>
          <input
            required
            className={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예시 · 문서 보완 안내"
          />
        </span>
      </label>
      {invalid && (
        <p role="alert" className="text-[#b32424]">
          문자나 숫자를 포함하고 중괄호, 꺾쇠, 세로줄, 빗금은 제외해 주세요.
        </p>
      )}
      {existing && (
        <p role="alert">
          이미 같은 이름이나 경로가 있습니다.{' '}
          <Link
            target="_blank"
            rel="noopener noreferrer"
            href={'/docs/' + existing.path}
            className="text-[#36c]"
          >
            {existing.title} 보기
          </Link>
        </p>
      )}
      <fieldset>
        <legend className="mb-2 font-bold">시작 서식</legend>
        <div className="flex flex-wrap gap-2">
          {presets.map((p, i) => (
            <button
              type="button"
              key={p.name}
              aria-pressed={preset === i}
              onClick={() => setPreset(i)}
              className="cursor-pointer rounded-sm border border-[#a2a9b1] px-4 py-2 aria-pressed:border-[#36c] aria-pressed:bg-[#eaf3ff] aria-pressed:font-bold aria-pressed:text-[#36c]"
            >
              {p.name}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 xl:grid-cols-2">
        <section className="min-w-0 space-y-3">
          <DocumentInsertButton pages={pages} editor={editor} change={setBody} />
          <label className="block font-bold">
            틀 원문
            {(nav.design || nav.error) && (
              <span className="block text-sm font-normal">
                공백 두 칸마다 하위 단계가 됩니다. 마지막 단계는 셀 내용이며 문서 사이는 · 로
                구분하세요.
              </span>
            )}
            <textarea
              ref={editor}
              className={input + ' mt-2 font-mono leading-6'}
              rows={10}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="마크다운으로 틀 내용을 작성하세요."
            />
          </label>
          <div className="space-y-3 border border-[#c8ccd1] bg-[#f8f9fa] p-4">
            <strong>변수 추가</strong>
            <p>
              원문에 커서를 놓고 변수를 넣으세요. <code>{'{{{제목|안내}}}'}</code>는 제목을 생략하면
              ‘안내’로 표시됩니다.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex-1 basis-28">
                변수 이름
                <input
                  className={input}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="제목"
                />
              </label>
              <label className="flex-1 basis-28">
                기본값 (선택)
                <input
                  className={input}
                  value={fallback}
                  onChange={(e) => setFallback(e.target.value)}
                  placeholder="안내"
                />
              </label>
              <button
                type="button"
                disabled={!key.trim() || /[{}|=]/.test(key) || /[{}|]/.test(fallback)}
                onClick={insert}
                className="border border-[#72777d] bg-white p-2 font-bold text-[#36c] disabled:opacity-50"
              >
                원문에 넣기
              </button>
            </div>
          </div>
        </section>
        <section className="min-w-0 space-y-3">
          <h2 className="font-bold">미리보기</h2>
          <div
            className="wiki-prose min-h-32 border border-[#a2a9b1] p-4 break-words"
            ref={(element) => {
              if (element) configureLinks(element, pages);
            }}
            dangerouslySetInnerHTML={{ __html: preview }}
          />
          <p className="text-xs text-[#54595d]">
            {nav.error ? (
              <span role="alert" className="text-red-700">
                {nav.error}
              </span>
            ) : nav.design ? (
              '묶음 이름은 하위 행 수에 맞춰 병합됩니다.'
            ) : (
              '[[문서명]]으로 직접 입력하거나 문서 인용 버튼으로 검색하세요.'
            )}
          </p>
          {fields.size > 0 && (
            <fieldset className="space-y-2">
              <legend className="font-bold">시험할 값 (저장되지 않음)</legend>
              {[...fields].map(([k, d]) => (
                <label className="block break-all" key={k}>
                  {k}
                  <input
                    className={input}
                    value={examples.get(k) ?? ''}
                    placeholder={d ?? '값 입력'}
                    onChange={(e) => setExamples(new Map(examples).set(k, e.target.value))}
                  />
                </label>
              ))}
            </fieldset>
          )}
          <h2 className="font-bold">문서에 넣을 구문</h2>
          <pre className="select-all whitespace-pre-wrap break-all border-l-4 border-[#36c] bg-[#f8f9fa] p-3">
            {usage}
          </pre>
        </section>
      </div>
      <div className="border-t border-[#a2a9b1] pt-4">
        <button
          disabled={disabled}
          className="rounded-sm bg-[#36c] px-5 py-2 font-bold text-white disabled:bg-[#72777d]"
        >
          {saving ? '저장 중…' : '틀 만들기'}
        </button>
      </div>
    </form>
  );
}
