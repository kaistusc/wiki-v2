"""Adapt the offline Lua copy only. No Wikibase lookup or GeoData indexing."""
import sys
source=sys.stdin.read()
guard="and not args[2] and mw.wikibase.getEntityObject()"
index="return mw.getCurrentFrame():callParserFunction('#coordinates', in_args) or ''"
if source.count(guard)!=1 or source.count(index)!=1:
    sys.exit('Unexpected Coordinates module')
source=source.replace(guard,"and not args[2] and mw.wikibase and mw.wikibase.getEntityObject()")
source=source.replace(index,"return '' -- no GeoData index in offline conversion")
source=source.replace('local contents, backward = formatTest(args)',"""if not args[1] and not args[2] then return '' end
    local contents, backward = formatTest(args)""")
print(source)
