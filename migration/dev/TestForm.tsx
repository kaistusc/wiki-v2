"use client";
import { useState } from "react";
type Action = "new" | "edit" | "delete" | "restore" | "upload";
export default function TestForm({
  action,
  id,
  revision,
  title,
  body,
  live,
}: {
  action: Action;
  id?: number;
  revision?: number;
  title?: string;
  body?: string;
  live?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const label = {
    new: "새 문서 저장",
    edit: "변경 저장",
    delete: "휴지통으로 이동",
    restore: "복구",
    upload: "파일 업로드",
  }[action];
  return (
    <form
      className="my-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          const res = await fetch("/dev/api/test", {
            method: "POST",
            body: data,
            headers: { "X-Kai-Test": "1" },
          });
          if (res.status === 401)
            throw Error(
              "로그인이 만료됐습니다. 새 탭에서 로그인한 후 다시 시도해 주세요.",
            );
          if (res.status === 413)
            throw Error("파일 크기나 저장 한도를 초과했습니다.");
          const result = await res.json();
          if (!res.ok) throw Error(result.message);
          location.assign(result.destination);
        } catch (err) {
          setBusy(false);
          setError(err instanceof Error ? err.message : "다시 시도해 주세요.");
        }
      }}
    >
      <input type="hidden" name="id" value={id ?? ""} />
      <input type="hidden" name="revision" value={revision ?? ""} />
      <input type="hidden" name="action" value={action} />
      {title && <h1 className="wiki-page-title">{title}</h1>}
      {action === "new" && (
        <label>
          제목
          <input
            className="border p-2 block w-full mb-4"
            name="title"
            required
            maxLength={150}
            defaultValue={title}
          />
        </label>
      )}
      {(action === "edit" || action === "new") && (
        <label>
          본문 · {live ? "위키텍스트" : "Markdown"}
          <textarea
            className="block w-full border p-3 my-3 font-mono text-sm"
            name="body"
            rows={21}
            required
            defaultValue={body}
          />
        </label>
      )}
      {action === "delete" && (
        <p className="my-3">
          이 문서를 테스트 사이트의 휴지통으로 옮길까요? 운영 위키에는 영향이
          없으며 휴지통에서 복구할 수 있습니다.
        </p>
      )}
      {action === "upload" && (
        <label>
          PNG, JPG, GIF, PDF · 최대 10MB
          <input
            className="block my-4 border p-3"
            type="file"
            name="file"
            required
            accept=".jpg,.jpeg,.gif,.png,.pdf"
          />
        </label>
      )}
      {error && (
        <p role="alert" className="text-red-700 my-3">
          {error}
        </p>
      )}
      <button className="wiki-save" disabled={busy}>
        {busy ? "처리 중…" : label}
      </button>
      {action !== "restore" && (
        <button className="ml-4" type="button" onClick={() => history.back()}>
          취소
        </button>
      )}
    </form>
  );
}
