import { pool } from "@/lib/db";
import { randomUUID } from "node:crypto";
import { remark } from "remark";
import gfm from "remark-gfm";
import html from "remark-html";

const fail = (message: string, status = 400) =>
  Response.json({ message }, { status });
const url = (path: string) =>
  "/dev/docs/" + path.split("/").map(encodeURIComponent).join("/");
const signatures = [
  ["89504e470d0a1a0a", "image/png", "png"],
  ["ffd8ff", "image/jpeg", "jpg"],
  ["474946383761", "image/gif", "gif"],
  ["474946383961", "image/gif", "gif"],
  ["255044462d", "application/pdf", "pdf"],
];
export async function POST(req: Request) {
  if (req.headers.get("x-sandbox") !== "write")
    return fail("접근할 수 없습니다.", 403);
  const data = await req.formData();
  const field = (name: string) => String(data.get(name) ?? "");
  const action = field("action"),
    id = Number(field("id")),
    base = Number(field("revision"));
  const body = field("body").replaceAll("\r\n", "\n");
  if (Buffer.byteLength(body) > 2000000 || body.includes("\0"))
    return fail("본문은 2MB 이하로 작성해 주세요.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const check = await client.query(
      "select current_database()='preview' and current_schema()='sandbox' and current_user='kai_tester' as ok",
    );
    if (!check.rows[0].ok) return fail("테스트 DB 연결을 확인해 주세요.", 503);
    let destination = "/dev";
    if (action === "upload") {
      const f = data.get("file");
      if (!(f instanceof File) || !f.size || f.size > 10485760)
        return fail("10MB 이하 파일을 선택해 주세요.");
      const bytes = Buffer.from(await f.arrayBuffer());
      const sig = signatures.find(([prefix]) =>
        bytes.subarray(0, 8).toString("hex").startsWith(prefix),
      );
      if (!sig) return fail("PNG, JPG, GIF, PDF만 지원합니다.");
      const name = f.name
        .normalize()
        .replace(/[\x00-\x1f\\/]/g, "")
        .slice(0, 200);
      if (
        !name.toLowerCase().endsWith("." + sig[2]) &&
        !(sig[2] === "jpg" && name.toLowerCase().endsWith(".jpeg"))
      )
        return fail("파일 확장자가 내용과 일치하지 않습니다.");
      await client.query("SELECT pg_advisory_xact_lock(793104)");
      const quota = await client.query(
        "SELECT coalesce(sum(size),0) AS used FROM uploads JOIN blobs USING(id)",
      );
      if (Number(quota.rows[0].used) + bytes.length > 1073741824)
        return fail("테스트 업로드 저장 공간이 가득 찼습니다.", 413);
      const key = randomUUID(),
        stored = key + "." + sig[2],
        path = "uploads/test/" + stored;
      await client.query(
        "INSERT INTO uploads(id,original_name,stored_name,mime_type,size,path,url,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,now())",
        [key, name, stored, sig[1], bytes.length, path, "/" + path],
      );
      await client.query("INSERT INTO blobs VALUES ($1,$2)", [key, bytes]);
      destination = "/dev/files/" + key;
    } else {
      const create = action === "new";
      if (!["new", "edit", "delete", "restore"].includes(action))
        return fail("잘못된 작업입니다.");
      const title = field("title").normalize().trim();
      if (
        create &&
        (!title || title.length > 150 || /[\x00-\x1f<>]/.test(title))
      )
        return fail("문서 제목을 확인해 주세요.");
      if ((create || action === "edit") && !body.trim())
        return fail("본문을 입력해 주세요.");
      const stamp = new Date().toISOString();
      let page;
      if (create) {
        await client.query("SELECT pg_advisory_xact_lock(793105)");
        if (
          (await client.query("SELECT 1 FROM pages WHERE title=$1", [title]))
            .rowCount
        )
          return fail("같은 제목이 있습니다. 휴지통도 확인해 주세요.", 409);
        const key = (await client.query("select nextval('new_id') as id"))
          .rows[0].id;
        const path = "test/" + key;
        await client.query(
          `insert into pages(id,path,title,content,render,"localeCode","createdAt","updatedAt","isPrivate","isPublished","authorId","creatorId",description) values($1,$2,$3,'','','en',$4,$4,false,false,0,0,'')`,
          [key, path, title, stamp],
        );
        await client.query(
          "insert into mw_preview_page(original,target) values($1,$2)",
          [-Number(key), key],
        );
        page = { id: key, path, content: "", live: false };
      } else {
        if (!Number.isSafeInteger(id) || !field("revision"))
          return fail("문서 정보를 확인해 주세요.");
        page = (
          await client.query(
            "select p.id,p.path,p.revision,p.content,exists(select 1 from mw_draft_backup b where b.id=p.id) as live from pages p where p.id=$1 for update",
            [id],
          )
        ).rows[0];
        if (
          !page ||
          page.revision !== base ||
          page.path.startsWith("__trash__/") !== (action === "restore")
        )
          return fail(
            "다른 변경이 있습니다. 본문을 복사한 뒤 새로고침해 주세요.",
            409,
          );
      }
      let path = page.path;
      if (action === "delete" || action === "restore") {
        if (action === "delete") {
          await client.query("insert into bin values($1,$2)", [id, path]);
          path = "__trash__/" + id;
          destination = "/dev/trash";
        } else {
          path = (
            await client.query("delete from bin where id=$1 returning path", [
              id,
            ])
          ).rows[0].path;
          destination = url(path);
        }
        await client.query(
          'update pages set path=$1, revision=revision+1,"updatedAt"=$2 where id=$3',
          [path, stamp, id],
        );
      } else {
        const render = page.live
          ? null
          : String(
              await remark()
                .use(gfm)
                .use(html, { sanitize: true })
                .process(body),
            );
        await client.query(
          'update pages set content=$1,render=coalesce($2,render),revision=revision+1,"updatedAt"=$3 where id=$4',
          [body, render, stamp, page.id],
        );
        destination = url(path);
      }
      await client.query(
        "insert into events(page,kind,body) values($1,$2,$3)",
        [page.id, action, page.content],
      );
    }
    await client.query("COMMIT");
    return Response.json({ destination });
  } catch (e) {
    console.error("sandbox write", (e as { code?: string }).code);
    return fail("저장에 실패했습니다. 다시 시도해 주세요.", 500);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
