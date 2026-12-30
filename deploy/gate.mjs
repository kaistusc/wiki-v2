import http from "node:http";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
const digest = (x) => createHash("sha256").update(x).digest();
const pass = digest(readFileSync("/password", "utf8").trim());
const sessions = new Map(),
  attempts = new Map();
const origin = "https://student.kaist.ac.kr";
const random = () => randomBytes(32).toString("hex");
const cookie = (token, seconds) =>
  `__Secure-kaiDev=${token}; Path=/dev; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
setInterval(() => {
  for (const m of [sessions, attempts])
    for (const [k, v] of m) if (v.until < Date.now()) m.delete(k);
}, 60000);
const form = (
  error,
) => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>카이위키 테스트 서버</title>
<style>body{background:#f4f7fa;color:#173353;font:16px system-ui;margin:0}main{max-width:320px;margin:14vh auto;background:white;padding:36px;border:1px solid #d8e1ed;border-radius:16px}small{color:#0759ab;letter-spacing:.1em}h1{font-size:24px}p{font-size:14px;color:#51647a}input,button{box-sizing:border-box;width:100%;padding:12px;border-radius:6px;border:1px solid #a9bace;margin-top:10px;font:inherit}button{background:#0759ab;color:white;cursor:pointer}strong{color:#b32227;font-size:14px}</style>
<main><small>KAIST WIKI · DEV</small><h1>카이위키 테스트 서버</h1><p>편집·삭제·업로드는 테스트 DB에만 저장됩니다.</p><form method="post" action="/dev/login"><label>테스트 비밀번호<input type="password" name="password" required autocomplete="current-password"></label><button>접속하기</button></form><strong>${error}</strong></main></html>`;
http
  .createServer(async (req, res) => {
    const send = (code, text = "", extra = {}) => {
      res.writeHead(code, {
        "Content-Type": "text/html; charset=utf-8",
        ...extra,
      });
      res.end(text);
    };
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      const u = new URL(req.url, origin),
        path = u.pathname;
      if (
        u.origin !== origin ||
        !/^\/dev(?:\/|$)/.test(path) ||
        req.url.split("?")[0] !== path
      )
        return send(404);
      // Only the last verified Git revision is public, never build logs or environment.
      if (path === "/dev/build" && req.method === "GET") {
        let revision = "";
        try {
          revision = readFileSync("/release/current", "utf8").trim();
        } catch {
          return send(503);
        }
        return send(200, /^[0-9a-f]{40}$/.test(revision) ? revision : "pending", {
          "Content-Type": "text/plain",
        });
      }
      const id = req.headers.cookie?.match(
        /(?:^|; *)__Secure-kaiDev=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      if (req.method === "POST" && req.headers.origin === origin) {
        if (path === "/dev/logout") {
          sessions.delete(id);
          return send(303, "", {
            Location: "/dev",
            "Set-Cookie": cookie("", 0),
          });
        }
        if (path === "/dev/login") {
          const ip = req.headers["x-real-ip"] || req.socket.remoteAddress;
          const now = Date.now();
          let a = attempts.get(ip);
          if (!a || a.until < now)
            attempts.set(ip, (a = { count: 0, until: now + 60000 }));
          if (++a.count > 10)
            return send(429, form("잠시 후 다시 시도해 주세요."));
          let body = "";
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 1024) return send(413);
          }
          if (
            !timingSafeEqual(
              pass,
              digest(new URLSearchParams(body).get("password") || ""),
            )
          )
            return send(401, form("비밀번호를 확인해 주세요."));
          const token = random();
          sessions.delete(id);
          sessions.set(token, { until: now + 8 * 3600000 });
          return send(303, "", {
            Location: "/dev",
            "Set-Cookie": cookie(token, 28800),
          });
        }
      }
      const session = sessions.get(id);
      if (!(session?.until > Date.now())) return send(401, form(""));
      const decoded = decodeURIComponent(path);
      if (
        /[\\\x00-\x1f%]/.test(decoded) ||
        decoded.split("/").some((x) => x === ".." || x === ".") ||
        !/^\/dev(?:\/(?:$|(?:write|upload|trash|docs|files|search|categories|recent|info|special|templates|users|revision|wiki)(?:\/|$)|w\/(?:index\.php$|images\/)|uploads\/(?:mw|test)\/|_next\/static\/|api\/(?:upload$|pdf-assets\/|wiki\/(?:auth\/(?:login|logout|session|page-permissions)$|branch$|pages$|(?:version|current|history)\/))|(?:logo\.png|favicon\.ico|icon\.svg)$)|$)/.test(
          decoded,
        )
      )
        return send(403);
      const login = path === "/dev/api/wiki/auth/login",
        logout = path === "/dev/api/wiki/auth/logout";
      const write = req.method === "POST";
      if (!write && !["GET", "HEAD"].includes(req.method)) return send(405);
      const headers = {
        host: "student.kaist.ac.kr",
        "x-forwarded-proto": "https",
      };
      if (write) {
        if (req.headers.origin !== origin) return send(403);
        if (!login && !logout && !session.jwt) return send(401);
        if (
          !login &&
          !logout &&
          path !== "/dev/api/upload" &&
          !req.headers["next-action"] &&
          !/^multipart\/form-data;/.test(req.headers["content-type"] || "")
        )
          return send(405);
        if (!session.window || session.window < Date.now()) {
          session.window = Date.now() + 60000;
          session.count = 0;
          session.logins = 0;
        }
        if (++session.count > 100 || (login && ++session.logins > 10))
          return send(429);
        if (
          !logout &&
          (!Number(req.headers["content-length"]) ||
            Number(req.headers["content-length"]) >
              (login ? 4096 : 11 * 1024 * 1024))
        )
          return send(413);
        if (logout) {
          delete session.jwt;
          return send(200, '{"ok":true}', {
            "Content-Type": "application/json",
          });
        }
        for (const key of [
          "origin",
          "next-action",
          "content-length",
          "content-type",
        ])
          if (req.headers[key]) headers[key] = req.headers[key];
      }
      if (session.jwt && !login) headers.cookie = "wikijs_token=" + session.jwt;
      for (const key of [
        "rsc",
        "next-router-state-tree",
        "next-router-prefetch",
        "accept",
        "accept-encoding",
      ])
        if (req.headers[key]) headers[key] = req.headers[key];
      const nonce = random();
      const policy = `default-src 'self'; worker-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://upload.wikimedia.org; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'`;
      headers["content-security-policy"] = policy;
      const upstream = http.request(
        {
          host: "reader",
          port: 3000,
          path: path + u.search,
          method: req.method,
          headers,
          timeout: 45000,
        },
        (r) => {
          if (login && write && r.statusCode === 200) {
            const jwt = r.headers["set-cookie"]
              ?.find((x) => x.startsWith("wikijs_token="))
              ?.split(";")[0]
              .slice("wikijs_token=".length);
            if (!jwt) {
              r.resume();
              return send(502);
            }
            session.jwt = jwt;
          }
          for (const key of [
            "content-type",
            "content-encoding",
            "content-disposition",
            "vary",
            "x-action-redirect",
            "x-action-revalidated",
            "x-action-not-found",
          ])
            if (r.headers[key]) res.setHeader(key, r.headers[key]);
          if (r.headers.location) {
            const target = new URL(r.headers.location, origin);
            res.setHeader(
              "Location",
              (/^\/dev(?:\/|$)/.test(target.pathname) ? "" : "/dev") +
                target.pathname +
                target.search +
                target.hash,
            );
          }
          res.setHeader(
            "Content-Security-Policy",
            path.startsWith("/dev/uploads/")
              ? "sandbox; default-src 'none'; frame-ancestors 'self'"
              : policy,
          );
          res.writeHead(r.statusCode);
          r.pipe(res);
        },
      );
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", () => {
        if (!res.headersSent) send(502);
        else res.destroy();
      });
      if (write) req.pipe(upstream);
      else upstream.end();
    } catch {
      if (!res.headersSent) send(400);
      else res.destroy();
    }
  })
  .listen(8080);
