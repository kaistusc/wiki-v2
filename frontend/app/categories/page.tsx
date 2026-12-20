import { redirect } from 'next/navigation';

import { categoryName, pageCategory } from '@/lib/organization';
import { fetchAllPages } from '@/lib/wiki';

import Categories from './Categories';

export default async function CategoryPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string; view?: string }>;
}) {
  const { name, view } = await searchParams;
  const pages = await fetchAllPages();
  const category = name && categoryName(name);
  const document = category && pages.find((p) => pageCategory(p.title) === category);
  if (document) redirect('/docs/' + document.path.split('/').map(encodeURIComponent).join('/'));
  return <Categories key={name ?? view} spaces={view === 'spaces'} name={name} pages={pages} />;
}
