// components/WikiError.tsx
import { ReactNode } from 'react';

import Link from '@/components/WikiLink';

interface WikiErrorProps {
  code?: number | string;
  title: string;
  message: string;
  showHomeButton?: boolean;
  actionButton?: ReactNode;
}

export default function WikiError({
  code,
  title,
  message,
  showHomeButton = true,
  actionButton,
}: WikiErrorProps) {
  return (
    <div>
      <header className="wiki-page-title">
        <h1>
          {title}
          {code && <> ({code})</>}
        </h1>
      </header>
      <p className="text-gray-600 mb-8 whitespace-pre-wrap leading-relaxed">{message}</p>

      <div className="flex items-center gap-4">
        {actionButton}

        {showHomeButton && (
          <Link
            href="/"
            className="inline-block px-6 py-2 bg-gray-200 text-gray-800 font-medium rounded-md hover:bg-gray-300 transition-colors"
          >
            대문으로 돌아가기
          </Link>
        )}
      </div>
    </div>
  );
}
