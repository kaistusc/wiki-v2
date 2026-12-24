import { pool } from "@/lib/db";
import { currentUserId } from "@/lib/pageAccess";
import { canUpdateFile } from "@/lib/files";
import { randomUUID } from "node:crypto";
export async function POST(req: Request) {
  const user = await currentUserId();
  if (!user) return new Response(null, { status: 401 });
  const data = await req.formData();
  const file = data.get("file"),
    root = String(data.get("root") || "");
  if (root && !(await canUpdateFile(root)))
    return new Response(null, { status: 403 });
  if (!(file instanceof File) || file.size === 0 || file.size > 10485760)
    return new Response(null, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const hex = bytes.subarray(0, 12).toString("hex");
  const kind =
    [
      ["89504e470d0a1a0a", "image/png", "png"],
      ["ffd8ff", "image/jpeg", "jpg"],
      ["47494638", "image/gif", "gif"],
      ["255044462d", "application/pdf", "pdf"],
    ].find(([h]) => hex.startsWith(h)) ||
    (/^52494646........57454250/.test(hex)
      ? ["", "image/webp", "webp"]
      : ["", "application/octet-stream", "bin"]);
  const name = file.name
    .normalize()
    .replace(/[\x00-\x1f\\/]/g, "")
    .slice(0, 200);
  const id = randomUUID(),
    stored = id + "." + kind[2],
    path = "uploads/test/" + stored,
    url = "/" + path;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(793104)");
    const quota = await client.query(
      "SELECT coalesce(sum(size),0) AS used FROM uploads JOIN test_blobs USING(id)",
    );
    if (Number(quota.rows[0].used) + bytes.length > 1073741824)
      return new Response(null, { status: 413 });
    await client.query(
      "INSERT INTO uploads(id,original_name,stored_name,mime_type,size,path,url,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,now())",
      [id, name, stored, kind[1], file.size, path, url],
    );
    await client.query("INSERT INTO test_blobs VALUES($1,$2)", [id, bytes]);
    await client.query(
      "INSERT INTO wiki_file_versions(upload_id,root_id,author_id,message) values($1,$2,$3,$4)",
      [id, root || id, user, String(data.get("message") || "").slice(0, 200)],
    );
    await client.query("COMMIT");
    return Response.json({ url: "/dev" + url, id: root || id });
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
