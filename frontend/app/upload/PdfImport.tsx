'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

import type { DraftControl } from '@/components/useLocalDraft';
import type { Draft } from '@/components/useDocumentSave';
import WikiEditorWrapper from '@/components/WikiEditorWrapper';
import { parseMarkdown, slugify } from '@/lib/parseMarkdown';
import { preparePdf, type PdfDraft, type PdfMode } from '@/lib/pdfImport';
import { escapeMarkdown } from '@/lib/pdfMarkdown';
import { uploadFile } from '@/lib/upload';

type Props = {
  draftControl: DraftControl;
  parent: string;
  allPages: { id: number; title: string; path: string }[];
  onSave: (draft: Draft) => Promise<void>;
};

export default function PdfImport({ draftControl, allPages, onSave, parent }: Props) {
  const [mode, setMode] = useState<PdfMode>('original');
  const [file, setFile] = useState<File>();
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState<PdfDraft>();
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [localPdfUrl, setLocalPdfUrl] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [jpgUrl, setJpgUrl] = useState('');

  useEffect(() => {
    if (!draft || !file) return;
    const pdf = URL.createObjectURL(file);
    setLocalPdfUrl(pdf);
    return () => URL.revokeObjectURL(pdf);
  }, [draft, file]);

  useEffect(() => {
    if (draft?.mode !== 'original') return;
    const url = URL.createObjectURL(draft.preview);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [draft]);

  function titleError(value: string) {
    const path = slugify(value);
    if (!path || /[\r\n]/.test(value)) return '문서명에 문자나 숫자를 입력해주세요.';
    if (['allpages', 'wanted'].includes(path))
      return '예약된 주소입니다. 다른 문서명을 입력해주세요.';
    return '';
  }

  async function saveDocument(markdown: string) {
    if (!file || !draft || progress) return;
    setError('');
    try {
      const { title: documentTitle, body } = parseMarkdown(markdown);
      const message = titleError(documentTitle);
      if (message) throw new Error(message);
      let original = pdfUrl;
      let preview = jpgUrl;
      await onSave({
        title: documentTitle,
        body: async () => {
          setProgress('파일을 올리고 문서를 저장하는 중…');
          try {
            original ||= await uploadFile(file);
            setPdfUrl(original);
            const label = escapeMarkdown(file.name.replace(/[\r\n]/g, ' '));
            let content = body;
            if (draft.mode === 'original') {
              preview ||= await uploadFile(draft.preview);
              setJpgUrl(preview);
              content = `[![PDF 첫 페이지 미리보기](${preview})](${original})`;
            }
            return `${content}\n\n---\n\n원본 PDF: [${label}](${original})`;
          } finally {
            setProgress('');
          }
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : '문서를 저장하지 못했습니다.');
      window.scrollTo({ top: 0 });
    } finally {
      setProgress('');
    }
  }

  async function submit() {
    if (!file || progress) return;
    if (draft) return saveDocument(`# ${title.trim()}`);
    setError('');
    try {
      setProgress(mode === 'original' ? '첫 페이지를 준비하는 중…' : 'PDF를 읽는 중…');
      setDraft(await preparePdf(file, mode, setProgress));
    } catch (e) {
      setError(e instanceof Error ? e.message : '파일을 처리하지 못했습니다.');
    } finally {
      setProgress('');
    }
  }

  const reset = () => {
    setDraft(undefined);
    setPdfUrl('');
    setLocalPdfUrl('');
    setJpgUrl('');
    setPreviewUrl('');
    setError('');
  };

  return (
    <section>
      <h1 className="border-b pb-3 text-3xl font-bold text-gray-900">파일 올리기</h1>
      <div className="my-5 max-w-3xl space-y-4">
        {!draft && (
          <fieldset disabled={!!progress} className="space-y-4">
            <label className="block font-semibold">
              PDF 파일
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="mt-2 block w-full border p-2 font-normal file:mr-3 file:cursor-pointer file:bg-gray-100 file:px-3 file:py-2"
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  reset();
                  if (selected && !/\.pdf$/i.test(selected.name)) {
                    setFile(undefined);
                    setError('PDF 파일을 선택해주세요.');
                    return;
                  }
                  setFile(selected);
                  setTitle(selected?.name.replace(/\.pdf$/i, '') ?? '');
                }}
              />
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-gray-900">
              <input
                type="checkbox"
                checked={mode === 'markdown'}
                onChange={(event) => {
                  setMode(event.target.checked ? 'markdown' : 'original');
                  setError('');
                }}
              />
              Markdown으로 변환하기
            </label>
            <p>
              {mode === 'markdown'
                ? '편집 가능한 Markdown 본문 아래에 원본 PDF 링크를 추가합니다.'
                : '첫 페이지 미리보기 아래에 원본 PDF 링크를 추가합니다. 이미지를 누르면 PDF가 새 탭에서 열립니다.'}
            </p>
            {mode === 'markdown' && (
              <p>
                스캔본이나 글자가 깨지는 페이지는 자동으로 문자 인식(OCR)을 사용합니다. 변환 후 표와
                문단의 순서를 확인해주세요.
              </p>
            )}
          </fieldset>
        )}
        {draft && (
          <div className="flex flex-wrap items-center gap-3">
            <strong className="break-all">{file?.name}</strong>
            <button
              type="button"
              disabled={!!progress}
              className="text-[#0745ad] underline"
              onClick={() => {
                if (
                  draft.mode === 'markdown' &&
                  !window.confirm('편집한 내용을 버리고 다시 선택할까요?')
                )
                  return;
                reset();
                setFile(undefined);
              }}
            >
              다시 선택
            </button>
          </div>
        )}
        {draft?.mode === 'original' && (
          <label className="block font-semibold">
            문서명
            <input
              className="mt-2 block w-full border p-2 font-normal"
              value={title}
              disabled={!!progress}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        )}
        {draft?.mode === 'markdown' && <p>첫 줄의 문서명과 변환된 본문을 확인한 후 저장하세요.</p>}
        {draft?.mode === 'markdown' && draft.ocrPages.length > 0 && (
          <p className="rounded border border-blue-200 bg-blue-50 p-3 text-sm">
            {draft.ocrPages.join(', ')}쪽에 문자 인식(OCR)을 사용했습니다. 이름과 숫자, 띄어쓰기를
            원본과 대조해주세요.{' '}
            {localPdfUrl && (
              <a
                href={localPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0745ad] underline"
              >
                원본 PDF 열기
              </a>
            )}
          </p>
        )}
        {draft?.mode === 'markdown' && draft.emptyPages.length > 0 && (
          <p className="text-amber-800">
            텍스트가 없어 제외한 페이지: {draft.emptyPages.join(', ')}쪽
          </p>
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        {draft?.mode !== 'markdown' && (
          <button
            type="button"
            disabled={!file || !!progress}
            onClick={() => void submit()}
            className="rounded bg-[#0745ad] px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {progress ||
              (draft ? '문서 저장' : mode === 'original' ? '미리보기' : 'Markdown으로 변환')}
          </button>
        )}
        {previewUrl && localPdfUrl && (
          <a
            className="block"
            href={localPdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="원본 PDF 새 탭에서 열기"
          >
            <Image
              unoptimized
              width={1280}
              height={1800}
              className="h-auto w-full border"
              src={previewUrl}
              alt="PDF 첫 페이지 미리보기"
            />
          </a>
        )}
        {previewUrl && localPdfUrl && (
          <p className="border-t border-slate-200 pt-3 text-sm text-slate-700">
            원본 PDF:{' '}
            <a
              className="break-all text-[#0745ad] underline"
              href={localPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {file?.name}
            </a>
          </p>
        )}
      </div>
      {draft?.mode === 'markdown' && (
        <WikiEditorWrapper
          draftControl={draftControl}
          contextPath={parent}
          storedContent={`# ${title}\n\n${draft.body}`}
          allPages={allPages}
          onSave={saveDocument}
          isNewPage
        />
      )}
    </section>
  );
}
