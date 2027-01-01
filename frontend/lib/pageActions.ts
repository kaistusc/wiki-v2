'use server';
import { redirect } from 'next/navigation';

import { pool } from './db';
import { calculatePermissions } from './pageRules';
import { getGroups, currentUserId, isAdmin } from './pageAccess';
import { ensurePolicies } from './policies';
import { withPageLocks } from './pageWrite';
import { readPage } from './pageStore';

export async function protect(id: number, data: FormData) {
  const user = await currentUserId();
  if (!user || !(await isAdmin())) throw new Error('관리자 권한이 필요합니다.');
  const reason = String(data.get('reason') ?? '')
    .trim()
    .slice(0, 200);
  const duration = String(data.get('duration'));
  if (!reason || !['off', '7', '30', 'forever'].includes(duration))
    throw new Error('보호 기간과 사유를 확인하세요.');
  await ensurePolicies();
  await withPageLocks([id], async () => {
    const page = await readPage(id);
    if (!page || page.path.startsWith('__trash__/')) throw new Error('문서를 찾을 수 없습니다.');
    const selected = duration === 'off' ? [] : data.getAll('group').map(Number);
    const allowed = (await getGroups(user, true))
      .filter(
        (group) => selected.includes(group.id) && calculatePermissions([group], page.path).canEdit
      )
      .map((group) => group.id);
    if (allowed.length !== selected.length)
      throw new Error('그룹 권한이 변경되었습니다. 다시 확인해 주세요.');
    await pool.query(
      `WITH action AS (INSERT INTO wiki_protection_log(page_id,author_id,enabled,reason,expires)
     VALUES($1,$2,$3,$4,now()+$5::int*interval '1 day') RETURNING id)
     INSERT INTO wiki_protection_groups(action_id,group_id) SELECT id,unnest($6::integer[]) FROM action`,
      [id, user, duration !== 'off', reason, Number(duration) || null, allowed]
    );
  });
  redirect('/info/' + id);
}
