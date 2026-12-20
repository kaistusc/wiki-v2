import { fetchAllPages } from '@/lib/wiki';

import ClientPage from '../../write/Client';

export const dynamic = 'force-dynamic';

export default async function NewTemplate({
  searchParams,
}: {
  searchParams: Promise<{ title?: string }>;
}) {
  const { title } = await searchParams;
  return <ClientPage templateMode allPages={await fetchAllPages()} prefillTitle={title} />;
}
