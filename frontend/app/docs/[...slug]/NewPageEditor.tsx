import { agendaDraft } from '@/lib/agenda';
import { fetchAllPages } from '@/lib/wiki';

import NewPageEditorClient from './NewPageEditorClient';

export default async function NewPageEditor({
  initialTitle = '',
  parent = '',
  form,
}: {
  initialTitle?: string;
  parent?: string;
  form?: string | string[];
}) {
  const allPages = await fetchAllPages();
  // 양식의 날짜가 어긋나지 않게 서버에서 만든다.
  const draft = agendaDraft(initialTitle, parent, form, allPages);

  return (
    <NewPageEditorClient
      allPages={allPages}
      initialTitle={draft?.title ?? initialTitle}
      initialBody={draft?.body}
    />
  );
}
