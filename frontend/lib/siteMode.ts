// Next.js inlines this public build flag. Do not store credentials here.
export const devMode = process.env.NEXT_PUBLIC_KAI_DEV === '1';
export const basePath = devMode ? '/dev' : '';
