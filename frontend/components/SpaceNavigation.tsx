'use client';
import { basePath } from '@/lib/siteMode';
import { useEffect, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';

import { buildTree, type NavNode } from '@/lib/buildTree';
import { categoryIndex, categoryHref, organization, type PageInfo } from '@/lib/organization';
import { decodeSlug } from '@/lib/parseMarkdown';

import Link from './WikiLink';

function branch(path: string, root: string) {
  return path === root || path.startsWith(root + '/');
}
function Nodes({ nodes, parent, path }: { nodes: NavNode[]; parent: string; path: string }) {
  const [more, setMore] = useState(false);
  const visible = nodes.filter((n, i) => more || i < 6 || branch(path, parent + '/' + n.name));
  return (
    <ul className="ml-1 border-l border-slate-300 pl-1.5">
      {visible.map((n) => (
        <Node key={n.name} node={n} root={parent + '/' + n.name} path={path} />
      ))}
      {visible.length < nodes.length && (
        <li>
          <button className="py-1 text-[#0745ad]" onClick={() => setMore(true)}>
            더 보기 ({nodes.length - visible.length})
          </button>
        </li>
      )}
    </ul>
  );
}
function Node({ node, root, path }: { node: NavNode; root: string; path: string }) {
  const [open, setOpen] = useState(branch(path, root));
  const title = node.title ?? node.name;
  return (
    <li className="my-1">
      <div className="flex items-start">
        {!!node.children.length && (
          <button
            type="button"
            className="mr-1 w-4 shrink-0 text-slate-600"
            aria-label={title + ' 하위 문서'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? '▾' : '▸'}
          </button>
        )}
        {node.path ? (
          <Link
            href={'/docs/' + node.path}
            aria-current={path === root ? 'page' : undefined}
            className="break-all text-[#0745ad] hover:underline aria-[current=page]:bg-blue-100 aria-[current=page]:font-bold"
          >
            {title}
          </Link>
        ) : (
          <span className="break-all">{title}</span>
        )}
      </div>
      {open && !!node.children.length && <Nodes parent={root} nodes={node.children} path={path} />}
    </li>
  );
}
export default function SpaceNavigation({
  pages,
  featured,
  roots,
}: {
  roots: string[];
  pages: PageInfo[];
  featured: string[];
}) {
  const pathname = usePathname();
  const params = useParams();
  const path = pathname.startsWith('/docs/') ? decodeSlug(params.slug).join('/') : '';
  const prefix = path.split('/')[0];
  const needed = roots.includes(prefix) ? prefix : '';
  const [loaded, setLoaded] = useState<{ root: string; pages: PageInfo[] }>();
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    fetch(basePath + '/api/wiki/branch?root=' + encodeURIComponent(needed), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data))
          setLoaded({ root: needed, pages: data });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [needed]);
  const branchPages = loaded?.root === needed ? loaded.pages : pages;
  const space = branchPages
    .filter((p) => branch(path, p.path) && organization(p.tags).space)
    .sort((a, b) => b.path.length - a.path.length)[0];
  const root = space?.path || path.split('/')[0];
  const members = branchPages.filter((p) => branch(p.path, root));
  let tree: NavNode | undefined = buildTree(members);
  for (const segment of root.split('/')) tree = tree?.children.find((n) => n.name === segment);
  const index = categoryIndex(pages);
  const groups = featured.length
    ? featured.map((name) => ({ name }))
    : index
        .filter((c) => !organization(c.description?.tags).categories.length)
        .sort((a, b) => b.members.length + b.children.length - a.members.length - a.children.length)
        .slice(0, 5);
  const link = 'block break-all py-0.5 text-[#0745ad] hover:underline';
  return (
    <nav aria-label="위키 탐색" className="mb-6 ml-1 space-y-5 text-xs">
      <section>
        <h3 className="mb-2 border-b border-slate-300 pb-1 font-bold">둘러보기</h3>
        <Link className={link} href="/">
          대문
        </Link>
        <Link className={link} href="/recent">
          최근 변경
        </Link>
        <Link className={link} href="/categories?view=spaces">
          단체별 문서 공간
        </Link>
        <Link className={link} href="/docs/allpages">
          전체 문서 목록
        </Link>
        <Link className={link} href="/docs/wanted">
          작성이 필요한 문서
        </Link>
      </section>
      {tree && (space || members.length > 1) && (
        <section>
          <h3 className="mb-2 border-b border-slate-300 pb-1 font-bold">현재 문서 공간</h3>
          <ul>
            <Node key={path} node={tree} root={root} path={path} />
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-2 border-b border-slate-300 pb-1 font-bold">문서 분류</h3>
        {groups.map((c) => (
          <Link className={link} key={c.name} href={categoryHref(c.name, pages)}>
            {c.name}
          </Link>
        ))}
        <Link className={link + ' font-semibold'} href="/categories">
          전체 분류 모아보기 →
        </Link>
      </section>
    </nav>
  );
}
