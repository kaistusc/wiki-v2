import { fetchAllPages } from '@/lib/wiki';

import Catalog from './Catalog';

export const dynamic = 'force-dynamic';

export default async function Templates() {
  const pages = (await fetchAllPages())
    .filter((p) => p.title.startsWith('틀:'))
    .sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true }));
  return <Catalog pages={pages} />;
}
