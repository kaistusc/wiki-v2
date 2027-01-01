export default function WikitextSource({ content }: { content: string }) {
  return (
    <div className="not-prose">
      <p className="mb-2 text-sm text-gray-600">옛 위키 문법 원문입니다.</p>
      <pre className="whitespace-pre-wrap break-words">{content}</pre>
    </div>
  );
}
