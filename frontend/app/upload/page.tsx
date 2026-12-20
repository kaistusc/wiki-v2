import { fetchAllPages } from '@/lib/wiki';

import ClientPage from '../write/Client';

export default async function UploadPage() {
  return <ClientPage allPages={await fetchAllPages()} importPdf />;
}
