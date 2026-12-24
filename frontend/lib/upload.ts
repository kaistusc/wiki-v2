import { basePath } from '@/lib/siteMode';
export async function uploadFile(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);

  const res = await fetch(basePath + '/api/upload', {
    method: 'POST',
    body: form,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || typeof data?.url !== 'string') {
    throw new Error(`${file.name} 파일을 올리지 못했습니다.`);
  }
  return data.url;
}
