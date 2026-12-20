'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

import {
  type Design,
  type Values,
  designParameters,
  labelText,
  resolveFields,
  outline,
  renderDesign,
  readValues,
  visualCall,
} from '@/lib/visualTemplate';
import { type TemplatePage, templateCalls } from '@/lib/templateSyntax';
import { injectTemplates } from '@/lib/templateRenderer';
import { getWikiPage } from '@/lib/wiki';

import DocumentList from './DocumentList';
import MarkdownViewer from './MarkdownViewer';

const Editor = dynamic(() => import('./WikiEditor'), { ssr: false });
export function RichField({
  isLabel = false,
  parameterNames,
  pages,
  value,
  change,
  busy,
  setBusy,
}: {
  isLabel?: boolean;
  parameterNames?: string[];
  pages: TemplatePage[];
  value: string;
  change: (text: string) => void;
  busy: boolean;
  setBusy: (flag: boolean) => void;
}) {
  return (
    <div className="vt-editor">
      <Editor
        parameterNames={parameterNames}
        isLabel={isLabel}
        compact
        templates={pages}
        initialMarkdown={value}
        onChange={change}
        isUploading={busy}
        onUploadingChange={setBusy}
      />
    </div>
  );
}

export function DesignPreview({
  design,
  values,
  pages,
}: {
  design: Design;
  values?: Values;
  pages: TemplatePage[];
}) {
  const [content, setContent] = useState('');
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const sample = renderDesign(design, values, 'sample', !values);
      void injectTemplates(sample, pages, getWikiPage)
        .then((result) => {
          if (active) setContent(result);
        })
        .catch(() => {
          if (active) setContent(sample);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [design, values, pages]);
  return (
    <div className="vt-preview">
      <MarkdownViewer pages={pages} content={content} />
    </div>
  );
}

export function FillTemplate({
  design,
  pages,
  title,
  selection,
  close,
  back,
}: {
  design: Design;
  pages: TemplatePage[];
  title: string;
  selection: string;
  close: (value?: string) => void;
  back: () => void;
}) {
  const call = templateCalls(selection).find((c) => c.title === title);
  const [values, setValues] = useState<Values>(() => readValues(call?.args ?? new Map()));
  const [busy, setBusy] = useState(false);
  const params = designParameters(design);
  const resolved = resolveFields(design, values);
  const tree = outline(resolveFields(design, values, true));
  const fields = resolved.flatMap((f, i) =>
    f.fixed ? [] : [{ ...f, label: tree[i].path.map((node) => labelText(node.label)).join(' › ') }]
  );
  const [open, setOpen] = useState<string | undefined>(fields[0]?.id);
  const missing = fields.filter(
    (f) =>
      f.required && !(f.documentList ? (values[f.id] ?? f.body) : values[f.id] || f.body).trim()
  );
  return (
    <div className="vt-ui">
      <header className="vt-bar">
        <button type="button" disabled={busy} onClick={back}>
          뒤로
        </button>
        <h2 id="template-heading">{title}</h2>
        <button type="button" onClick={() => close()}>
          취소
        </button>
      </header>
      <div className="vt-grid">
        <div>
          <p>
            {design.description ||
              '항목을 선택해 내용을 작성하세요. 빈 항목에는 기본값이 적용됩니다.'}
          </p>
          {params.size > 0 && (
            <section className="vt-card">
              <h3>구성 요소 매개변수</h3>
              {Array.from(params, ([name, fallback]) => {
                const key = 'param:' + name;
                return (
                  <label key={key}>
                    {name}
                    <input
                      value={values[key] ?? ''}
                      placeholder={fallback ?? '값 입력'}
                      onChange={(e) => {
                        const value = e.target.value;
                        setValues((old) => ({ ...old, [key]: value }));
                      }}
                    />
                  </label>
                );
              })}
            </section>
          )}
          {!params.size && !fields.length && <p>모든 문서에 같은 내용이 표시됩니다.</p>}
          {fields.map((f) => (
            <div className="vt-card" key={f.id}>
              <button
                className="vt-expand"
                type="button"
                disabled={busy}
                aria-expanded={open === f.id}
                onClick={() => setOpen(open === f.id ? undefined : f.id)}
              >
                {open === f.id ? '−' : '＋'} {f.label}
                {f.required ? ' *' : ''}{' '}
                <small>{values[f.id] ? '입력됨' : f.body ? '기본값' : '비어 있음'}</small>
              </button>
              {open === f.id &&
                (f.documentList ? (
                  <DocumentList
                    pages={pages}
                    value={values[f.id] ?? f.body}
                    change={(v) => setValues((old) => ({ ...old, [f.id]: v }))}
                  />
                ) : (
                  <RichField
                    pages={pages}
                    busy={busy}
                    setBusy={setBusy}
                    value={values[f.id] ?? ''}
                    change={(v) => setValues((old) => ({ ...old, [f.id]: v }))}
                  />
                ))}
            </div>
          ))}
        </div>
        <aside>
          <h3>미리보기</h3>
          <DesignPreview design={design} values={values} pages={pages} />
        </aside>
      </div>
      <footer className="vt-bar">
        {missing.length > 0 && (
          <span role="status">필수 입력 · {missing.map((f) => f.label).join(', ')}</span>
        )}
        <button
          type="button"
          className="vt-primary"
          disabled={busy || !!missing.length}
          onClick={() => close(visualCall(title, values))}
        >
          {call ? '변경사항 적용' : '문서에 넣기'}
        </button>
      </footer>
    </div>
  );
}
