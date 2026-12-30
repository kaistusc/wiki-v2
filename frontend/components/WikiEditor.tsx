'use client';
import { basePath } from '@/lib/siteMode';

import { useCallback, useState, useRef, useEffect, useEffectEvent } from 'react';
import Editor from '@toast-ui/editor';
import '@toast-ui/editor/dist/toastui-editor.css';
import '@toast-ui/editor-plugin-color-syntax/dist/toastui-editor-plugin-color-syntax.css';
import '../app/styles/tui-color-picker-fixed.css';
import './wikiTables.css';
import colorSyntax from '@toast-ui/editor-plugin-color-syntax';

import { normalizeReferences, isReferenceTableLine, shortDocumentLinks } from '@/lib/documentLink';
import { installTableInput, stableTableCells } from '@/lib/editorTable';
import { configureLinks } from '@/lib/configureLinks';
import { restoreDateLines } from '@/lib/markdownDates';
import { templateCalls, type TemplatePage } from '@/lib/templateSyntax';
import { installTableSelection, type TableSelection } from '@/lib/tableSelection';

import TableEditDialog from './TableEditDialog';
import ParameterButton from './ParameterButton';
import DocumentPicker from './DocumentPicker';
import TemplateDialog from './TemplateDialog';

type Props = {
  parameterNames?: string[];
  isLabel?: boolean;
  compact?: boolean;
  templates: TemplatePage[];
  initialMarkdown: string;
  isUploading: boolean;
  onUploadingChange: (uploading: boolean) => void;
  onChange: (markdown: string) => void;
};

const PRIMARY_COLOR = '#0745AD';
const PRIMARY_DARK_COLOR = '#063A8F';
const DANGER_COLOR = '#BB0001';

const toolbarIcons = {
  '문서 인용': 'M4 3h12v8M4 3v18h9M7 7h6M7 11h4M14 17h8m-4-4 4 4-4 4',
  '틀 삽입': 'M3 4h6a3 3 0 1 1 6 0h5v6a3 3 0 1 1 0 6v5h-6a3 3 0 1 0-6 0H3v-6a3 3 0 1 0 0-6Z',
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

  const res = await fetch(basePath + '/api/upload', {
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
  parameterNames,
  isLabel = false,
  compact = false,
  templates,
  initialMarkdown,
  onChange,
  isUploading,
  onUploadingChange,
}: Props) {
  const [table, setTable] = useState<TableSelection>();
  const [selection, setSelection] = useState<string>();
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<InstanceType<typeof Editor>>(null);
  const [picking, setPicking] = useState<string>();
  const [tokens] = useState(() => new Map<string, string>());
  function shorten(raw: string) {
    const call = templateCalls(raw)[0];
    if (!call?.args.has('@v1')) return raw;
    const token = '{{' + call.title.slice(2) + '|#' + (tokens.size + 1) + '}}';
    tokens.set(token, raw);
    return token;
  }
  const [titles] = useState(() => new Map(templates.map((p) => [p.title, p])));
  const [initialValue] = useState(() =>
    normalizeReferences(shortDocumentLinks(initialMarkdown, templates), titles).replace(
      /\{\{[^{}]+\|@v1=[a-zA-Z0-9+/=]+\}\}/g,
      shorten
    )
  );
  const [present, setPresent] = useState(initialValue);
  const range = useRef<ReturnType<InstanceType<typeof Editor>['getSelection']> | null>(null);
  function finish(value?: string) {
    const editor = editorRef.current;
    setSelection(undefined);
    setPicking(undefined);
    if (!editor) return;
    if (range.current) editor.setSelection(range.current[0], range.current[1]);
    const start = range.current?.[0];
    range.current = null;
    if (value) {
      const text = shorten(value);
      const firstLine = editor.getMarkdown().split('\n')[0];
      if (!compact && Array.isArray(start) && start[0] === 1 && /^#\s/.test(firstLine)) {
        editor.setSelection([1, firstLine.length + 1]);
        editor.replaceSelection('\n\n' + text + '\n');
      } else editor.replaceSelection(text);
    }
    editor.focus();
  }
  const editToken = useCallback(
    (token: string, offset: number) => {
      const editor = editorRef.current;
      if (!editor) return;
      const before = editor.getMarkdown().slice(0, offset).split('\n');
      const column = before[before.length - 1].length + 1;
      range.current = [
        [before.length, column],
        [before.length, column + token.length],
      ];
      setSelection(tokens.get(token));
    },
    [tokens]
  );
  const configurePreview = useEffectEvent((preview: HTMLElement) =>
    configureLinks(preview, templates)
  );
  const notifyChange = useEffectEvent(() => {
    const editor = editorRef.current;
    if (editor) {
      const md = editor.getMarkdown();
      setPresent(md);
      onChange(md.replace(/\{\{[^{}]+\|#\d+\}\}/g, (token) => tokens.get(token) ?? token));
    }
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
      const res = await fetch(basePath + '/api/upload', {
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

    const documentButton = createToolbarButton('문서 인용', () => {
      range.current = editor.getSelection();
      setPicking(editor.getSelectedText());
    });
    const templateButton = createToolbarButton('틀 삽입', () => {
      range.current = editor.getSelection();
      const selected = editor.getSelectedText();
      setSelection(tokens.get(selected) ?? selected);
    });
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
      initialValue,
      previewStyle: compact ? 'tab' : 'vertical',
      height: isLabel ? '200px' : compact ? '270px' : '70vh',
      initialEditType: 'markdown',
      hideModeSwitch: true,
      plugins: [
        stableTableCells,
        [colorSyntax, { preset: [PRIMARY_COLOR, PRIMARY_DARK_COLOR, DANGER_COLOR] }],
      ],
      events: {
        beforePreviewRender(html) {
          if (!html.includes('[[') || /^\s*<(?:tr|td|th|thead|tbody)\b/i.test(html)) return html;
          const fragment = document.createElement('div');
          fragment.innerHTML = html;
          configurePreview(fragment);
          return fragment.innerHTML;
        },
      },
      hooks: {
        addImageBlobHook: (blob, callback) => {
          onUploadingChange(true);
          void handleImageUpload(blob, callback)
            .catch(() => alert('이미지 업로드 실패'))
            .finally(() => onUploadingChange(false));
        },
      },
      toolbarItems: [
        [
          { name: 'documentLink', el: documentButton, tooltip: '문서 인용 [[문서명]]' },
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
          { name: 'template', el: templateButton, tooltip: '틀 삽입' },
          { name: 'footnote', el: footnoteButton, tooltip: '각주 삽입' },
        ],
      ],
    });
    function protectCell(event: InputEvent | ClipboardEvent) {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest('.toastui-editor-md-container .ProseMirror')
      )
        return;
      const paste = 'clipboardData' in event;
      const input = paste ? event.clipboardData?.getData('text/plain') : event.data;
      if (!input?.includes('|') || (!paste && event.isComposing)) return;
      const [start] = editor.getSelection();
      if (!Array.isArray(start)) return;
      const line = editor.getMarkdown().split('\n')[start[0] - 1];
      const prefix = line.slice(0, start[1] - 1);
      const safe =
        input === '|' && isReferenceTableLine(line) && /\[\[[^\[\]|\\]+$/.test(prefix)
          ? '\\|'
          : normalizeReferences(input, titles);
      if (safe === input) return;
      event.preventDefault();
      event.stopPropagation();
      editor.replaceSelection(safe);
    }
    host.addEventListener('beforeinput', protectCell, true);
    host.addEventListener('paste', protectCell, true);
    const removeTableSelection = installTableSelection(host, () => editor.getMarkdown(), setTable);
    const removeTableInput = installTableInput(editor, host);
    editorRef.current = editor;
    const updatePreview = () => {
      restoreDateLines(host);
      const preview = host.querySelector<HTMLElement>('.toastui-editor-md-preview');
      if (preview) configurePreview(preview);
    };
    editor.on('afterPreviewRender', updatePreview);
    updatePreview();
    editor.on('change', () => notifyChange());

    function clickToken() {
      const [start] = editor.getSelection();
      if (!Array.isArray(start) || editor.getSelectedText()) return;
      const lines = editor.getMarkdown().split('\n');
      const offset =
        lines.slice(0, start[0] - 1).reduce((sum, line) => sum + line.length + 1, 0) + start[1] - 1;
      for (const m of editor.getMarkdown().matchAll(/\{\{[^{}]+\|#\d+\}\}/g)) {
        if (tokens.has(m[0]) && offset > m.index && offset < m.index + m[0].length) {
          editToken(m[0], m.index);
          break;
        }
      }
    }
    const area = host.querySelector('.toastui-editor-md-container .ProseMirror');
    area?.addEventListener('click', clickToken);
    return () => {
      area?.removeEventListener('click', clickToken);
      editorRef.current = null;
      fileButtonRef.current = null;
      host.removeEventListener('beforeinput', protectCell, true);
      host.removeEventListener('paste', protectCell, true);
      removeTableSelection();
      removeTableInput();
      editor.destroy();
    };
  }, [compact, isLabel, editToken, initialValue, onUploadingChange, titles, tokens]);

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

      {compact && (
        <div className="vt-tools">
          {parameterNames && (
            <ParameterButton
              target={isLabel ? '항목 이름' : '내용'}
              names={parameterNames}
              insert={(token) => {
                const editor = editorRef.current;
                editor?.replaceSelection(token);
                editor?.focus();
              }}
            />
          )}
          <small>외부 주소는 도구 모음의 링크 버튼을 사용하세요.</small>
        </div>
      )}
      <div ref={hostRef} />
      {table && (
        <TableEditDialog
          {...table}
          close={(value) => {
            setTable(undefined);
            if (value !== undefined)
              editorRef.current?.replaceSelection(value, table.source.start, table.source.end);
          }}
        />
      )}
      {Array.from(present.matchAll(/\{\{[^{}]+\|#\d+\}\}/g)).map(
        (m) =>
          tokens.has(m[0]) && (
            <button
              className="vt-edit-call"
              key={m.index}
              type="button"
              onClick={() => editToken(m[0], m.index)}
            >
              {m[0].slice(2, -2).replace('|', ' ')} 편집
            </button>
          )
      )}
      {picking !== undefined && (
        <DocumentPicker initialLabel={picking} pages={templates} close={finish} />
      )}
      {selection !== undefined && (
        <TemplateDialog pages={templates} selection={selection} close={finish} />
      )}
    </>
  );
}
