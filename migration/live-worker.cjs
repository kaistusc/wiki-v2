// Run outside the web process. The parser container has no network or database credentials.
const { Client } = require("../frontend/node_modules/pg");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const convert = require("./format-html.cjs");
const db = new Client({
  host: "127.0.0.1",
  port: 55439,
  database: "preview",
  user: "postgres",
  password: fs.readFileSync(process.argv[2], "utf8").trim(),
});
const php = `set -eu
KAI_INPUT=$(mktemp /tmp/kai/input.XXXXXX)
export KAI_INPUT
trap 'rm -f "$KAI_INPUT"' EXIT
cat > "$KAI_INPUT"
echo 'require "/tmp/kai/live.php";' | php -d memory_limit=768M maintenance/run.php eval`;
async function batch() {
  const { rows } =
    await db.query(`select p.id,p.title,p.content,case when md5(p.content)=s.baseline then s.raw else p.content end as body,q.version
   from mw_pending q join pages p using(id) join mw_live s using(id) where not failed order by queued limit 12`);
  if (!rows.length) return false;
  const overrides = await db.query(
    `select title,content from mw_live s join pages p using(id) where md5(content)<>s.baseline and p.path not like '__trash__/%'`,
  );
  const payload = [
    rows.map((p) => [p.id, p.title, p.body]),
    Object.fromEntries(overrides.rows.map((p) => [p.title, p.content])),
  ];
  const result = execFileSync(
    "docker",
    ["exec", "-i", "kai-format", "sh", "-c", php],
    {
      input: JSON.stringify(payload),
      maxBuffer: 64000000,
      timeout: 90000,
      encoding: "utf8",
    },
  );
  const records = result
    .trim()
    .split("\n")
    .filter((x) => x.startsWith("["))
    .map((x) => JSON.parse(x));
  if (records.length !== rows.length) throw Error("Incomplete parser response");
  const paths = new Map(
    (await db.query("SELECT title,path FROM pages")).rows.map((p) => [
      p.title.normalize(),
      p.path,
    ]),
  );
  const files = new Map(
    (
      await db.query(
        "SELECT original_name,id,url,mime_type as type FROM uploads WHERE NOT EXISTS (SELECT 1 FROM wiki_file_versions v WHERE v.upload_id=uploads.id AND v.root_id<>uploads.id)",
      )
    ).rows.map((f) => [f.original_name.replaceAll("_", " ").normalize(), f]),
  );
  for (const [id, raw, errors, deps] of records) {
    const page = rows.find((r) => r.id === id);
    if (errors) {
      console.warn("Parser errors", id, errors);
      await db.query(
        "UPDATE mw_pending SET failed=true WHERE id=$1 AND version=$2",
        [id, page.version],
      );
      continue;
    }
    const { html, toc } = convert(raw, paths, files);
    await db.query("BEGIN");
    try {
      // Lock in the same order as a normal edit. Discard stale renders.
      const current = await db.query(
        "SELECT 1 FROM pages WHERE id=$1 AND content=$2 AND title=$3 FOR UPDATE",
        [id, page.content, page.title],
      );
      if (
        current.rowCount &&
        (
          await db.query("DELETE FROM mw_pending WHERE id=$1 AND version=$2", [
            id,
            page.version,
          ])
        ).rowCount
      ) {
        await db.query("UPDATE pages SET render=$2,toc=$3 WHERE id=$1", [
          id,
          html,
          JSON.stringify(toc),
        ]);
        await db.query(
          "INSERT INTO mw_uses SELECT $1,p.id FROM pages p JOIN mw_live USING(id) WHERE p.title=ANY($2::text[]) ON CONFLICT DO NOTHING",
          [id, deps],
        );
        console.log("Rendered", id, html.length);
      }
      await db.query("COMMIT");
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    }
  }
  return true;
}
async function main() {
  await db.connect();
  if (
    !(await db.query("SELECT pg_try_advisory_lock(83719802) AS ok")).rows[0].ok
  )
    throw Error("Worker already running");
  if (process.argv.includes("--once")) {
    while (await batch()) {}
    await db.end();
    return;
  }
  let active = false,
    again = false;
  async function drain() {
    if (active) {
      again = true;
      return;
    }
    active = true;
    try {
      do {
        again = false;
        while (await batch()) {}
      } while (again);
    } catch (e) {
      console.error("Worker error", e.code ?? e.name);
    } finally {
      active = false;
    }
  }
  db.on("notification", drain);
  await db.query("LISTEN kai_format");
  setInterval(drain, 30000);
  await drain();
}
main().catch((e) => {
  console.error(e.message.slice(0, 250));
  process.exit(1);
});
