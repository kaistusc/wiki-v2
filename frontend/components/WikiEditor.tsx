'use client';

import { useRef, useEffect, useEffectEvent } from 'react';
import Editor from '@toast-ui/editor';
import '@toast-ui/editor/dist/toastui-editor.css';
import '@toast-ui/editor-plugin-color-syntax/dist/toastui-editor-plugin-color-syntax.css';
import '../app/styles/tui-color-picker-fixed.css';
import colorSyntax from '@toast-ui/editor-plugin-color-syntax';

import { restoreDateLines } from '@/lib/markdownDates';

type Props = {
  initialMarkdown: string;
  isUploading: boolean;
  onUploadingChange: (uploading: boolean) => void;
  onChange: (markdown: string) => void;
};

const PRIMARY_COLOR = '#0745AD';
const PRIMARY_DARK_COLOR = '#063A8F';
const DANGER_COLOR = '#BB0001';

const toolbarIcons = {
  밑줄: 'M6 3v7a6 6 0 0 0 12 0V3M4 21h16',
  '파일 첨부': 'm21 11-9 9a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.9-2.9l8-8',
  '각주 삽입': 'M2 9h5M2 14h9M2 19h16M12 3h-2v8h2M14 6l2-1v4M15 9h2M19 3h2v8h-2',
};

const createToolbarButton = (label: keyof typeof toolbarIcons, onClick: () => void) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'wiki-toolbar-action';
  button.setAttribute('aria-label', label);
  button.innerHTML = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="${toolbarIcons[label]}" />
  </svg>`;
  button.addEventListener('click', onClick);
  return button;
};

const handleImageUpload = async (
  blob: Blob | File,
  callback: (url: string, altText?: string) => void
) => {
  const file = blob instanceof File ? blob : new File([blob], 'image.png', { type: blob.type });
  const fd = new FormData();
  fd.append('file', file);

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: fd,
  });

  if (!res.ok) {
    alert('이미지 업로드 실패');
    return;
  }

  const { url } = await res.json();
  callback(url, file.name);
};

export default function MarkdownEditor({
  initialMarkdown,
  onChange,
  isUploading,
  onUploadingChange,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<InstanceType<typeof Editor>>(null);
  const initialValue = useRef(initialMarkdown);
  const notifyChange = useEffectEvent(() => {
    const editor = editorRef.current;
    if (editor) onChange(editor.getMarkdown());
  });
  const fileButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isUploading) return;
    onUploadingChange(true);

    const fd = new FormData();
    fd.append('file', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: fd,
      });

      if (!res.ok) {
        alert('파일 업로드 실패');
        return;
      }

      const { url } = await res.json();
      const editorInstance = editorRef.current;
      if (editorInstance) {
        const currentMarkdown = editorInstance.getMarkdown();
        const label = file.name.replace(/[\r\n]/g, ' ').replace(/[\\[\]*_`~<>&]/g, '\\$&');
        const href = encodeURI(url).replaceAll('(', '%28').replaceAll(')', '%29');
        editorInstance.setMarkdown(currentMarkdown + '\n\n' + `[${label}](${href})`);
      }
    } catch (error) {
      console.error('파일 업로드 중 오류 발생:', error);
      alert('파일 업로드 중 오류가 발생했습니다.');
    } finally {
      onUploadingChange(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // 툴바 DOM과 편집기 인스턴스를 함께 생성하고 함께 정리한다.
    const fileButton = createToolbarButton('파일 첨부', () => fileInputRef.current?.click());
    fileButtonRef.current = fileButton;

    const footnoteButton = createToolbarButton('각주 삽입', () => {
      const editorInstance = editorRef.current;
      if (!editorInstance) return;

      const md = editorInstance.getMarkdown();
      const matches = md.match(/\[\^(\d+)\]/g);
      let nextId = 1;

      if (matches) {
        const ids = matches
          .map((m: string) => parseInt(m.replace(/\D/g, ''), 10))
          .filter((n: number) => !isNaN(n));

        if (ids.length > 0) {
          nextId = Math.max(...ids) + 1;
        }
      }

      editorInstance.insertText(`[^${nextId}]`);

      const currentMD = editorInstance.getMarkdown();
      editorInstance.setMarkdown(`${currentMD}\n\n[^${nextId}]: 각주 내용을 입력하세요.`);
    });

    const underlineButton = createToolbarButton('밑줄', () => {
      const selected = editor.getSelectedText();
      const [start] = editor.getSelection();
      const text = selected || '밑줄 텍스트';
      editor.replaceSelection(`<u>${text}</u>`);
      if (!selected && Array.isArray(start)) {
        const [line, column] = start;
        editor.setSelection([line, column + 3], [line, column + 3 + text.length]);
      }
      editor.focus();
    });

    const editor = new Editor({
      el: host,
      initialValue: initialValue.current,
      previewStyle: 'vertical',
      linkAttributes: { target: '_blank', rel: 'noopener noreferrer' },
      height: '70vh',
      initialEditType: 'markdown',
      hideModeSwitch: true,
      plugins: [[colorSyntax, { preset: [PRIMARY_COLOR, PRIMARY_DARK_COLOR, DANGER_COLOR] }]],
      hooks: {
        addImageBlobHook: (blob, callback) => {
          void handleImageUpload(blob, callback);
        },
      },
      toolbarItems: [
        [
          'heading',
          'bold',
          'italic',
          { name: 'underline', el: underlineButton, tooltip: '밑줄' },
          'strike',
        ],
        ['hr', 'quote'],
        ['ul', 'ol', 'task'],
        ['image', 'link', 'table'],
        ['code', 'codeblock'],
        [
          { name: 'attachFile', el: fileButton, tooltip: '파일 첨부' },
          { name: 'footnote', el: footnoteButton, tooltip: '각주 삽입' },
        ],
      ],
    });
    editorRef.current = editor;
    const updateDates = () => restoreDateLines(host);
    editor.on('afterPreviewRender', updateDates);
    updateDates();
    editor.on('change', () => notifyChange());

    return () => {
      editorRef.current = null;
      fileButtonRef.current = null;
      editor.destroy();
    };
  }, []);

  useEffect(() => {
    const button = fileButtonRef.current;
    if (!button) return;
    button.disabled = isUploading;
    button.setAttribute('aria-busy', String(isUploading));
    button.setAttribute('aria-label', isUploading ? '첨부 중' : '파일 첨부');
  }, [isUploading]);

  return (
    <>
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          void handleFileChange(e);
        }}
        style={{ display: 'none' }}
      />

      <div ref={hostRef} />
    </>
  );
}
