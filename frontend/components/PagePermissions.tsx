'use client';
import { basePath } from '@/lib/siteMode';

import { useParams, usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';

import { decodeSlug } from '@/lib/parseMarkdown';

type Permissions = {
  loggedIn: boolean;
  canEdit: boolean;
  canMove: boolean;
  canCreate: boolean;
  canDelete: boolean;
  editGroups: string[];
};

type PermissionResult = { path: string; permissions: Permissions | null };
const PermissionContext = createContext<PermissionResult | undefined>(undefined);

export function PagePermissionProvider({ children }: { children: React.ReactNode }) {
  const { slug } = useParams();
  const pathname = usePathname();
  const path =
    pathname.startsWith('/docs/') && Array.isArray(slug) && slug.at(-1) !== '_new'
      ? decodeSlug(slug).join('/')
      : '';
  const [result, setResult] = useState<PermissionResult>();

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const query = new URLSearchParams({ path });
        const response = await fetch(`${basePath}/api/wiki/auth/page-permissions?${query}`, {
          cache: 'no-store',
          signal,
        });
        if (!response.ok) throw new Error('권한 조회 실패');
        const permissions: Permissions = await response.json();
        if (!signal.aborted) setResult({ path, permissions });
      } catch {
        if (!signal.aborted) setResult({ path, permissions: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [path]);

  return (
    <PermissionContext.Provider value={result?.path === path ? result : undefined}>
      {children}
    </PermissionContext.Provider>
  );
}

export function usePagePermissions() {
  return useContext(PermissionContext)?.permissions;
}
