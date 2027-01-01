import { NextResponse } from 'next/server';

import { categoryHistory } from '@/lib/categoryHistory';
import { revisionFormats } from '@/lib/importedPage';
import { canReadPage } from '@/lib/pageAccess';
import { readHistory } from '@/lib/pageStore';

type RouteContext = {
  params: Promise<{
    pageId: string;
  }>;
};

export async function GET(_req: Request, { params }: RouteContext) {
  try {
    const { pageId } = await params;
    const parsedPageId = Number(pageId);

    if (!Number.isInteger(parsedPageId) || parsedPageId <= 0) {
      return NextResponse.json({ message: 'Invalid pageId' }, { status: 400 });
    }

    if (!(await canReadPage(parsedPageId))) {
      return NextResponse.json({ message: 'Page not found' }, { status: 404 });
    }

    const items = await readHistory(parsedPageId);
    // Newest first: the text of each revision is in the row listed just before it.
    const formats = await revisionFormats(
      parsedPageId,
      items.map((_, i) => items[i - 1]?.versionId ?? null)
    );
    const trail = items.map((item, i) => ({ ...item, format: formats[i] }));

    const categoryChanges = await categoryHistory(parsedPageId);
    return NextResponse.json({
      trail,
      categoryChanges,
      total: trail.length + categoryChanges.length,
    });
  } catch (error) {
    console.error('Failed to fetch wiki history:', error);

    return NextResponse.json({ message: 'Failed to fetch wiki history' }, { status: 500 });
  }
}
