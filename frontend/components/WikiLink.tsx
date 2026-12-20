import Link from 'next/link';
import type { ComponentProps } from 'react';

export default function WikiLink({ href, ...props }: ComponentProps<typeof Link>) {
  const fragment = typeof href === 'string' && href.startsWith('#');
  return (
    <Link
      href={href}
      target={fragment ? '_self' : '_blank'}
      rel={fragment ? undefined : 'noopener noreferrer'}
      {...props}
    />
  );
}
