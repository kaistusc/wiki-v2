#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
site=$1
[[ "$site" =~ ^/private/tmp/kai-preview\.[a-zA-Z0-9]+/(site|release-[a-z0-9]+)$ && -f "$site/../admin" ]]
mkdir -p "$site/app/api/wiki/branch"
for file in app/icon.svg lib/files.ts 'app/files/[id]/page.tsx' app/api/wiki/branch/route.ts lib/importedPage.ts components/importedPage.css components/MarkdownViewer.tsx components/SpaceNavigation.tsx app/layout.tsx app/page.tsx 'app/docs/[...slug]/page.tsx' 'app/docs/[...slug]/ClientEditor.tsx' components/{SearchBar,WikiEditorWrapper,useDocumentSave}.tsx lib/{pageDirectory,pageSubset,wiki}.ts; do
  cp "frontend/$file" "$site/$file"
done
python3 migration/install-preview.py "$site"
