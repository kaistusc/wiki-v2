import { NextRequest, NextResponse } from 'next/server';

export async function proxy(req: NextRequest) {
  if (['/logo.png','/icon.svg','/favicon.ico'].includes(req.nextUrl.pathname))
    return NextResponse.next();
  if (req.nextUrl.pathname === '/api/wiki/auth/login' && req.method === 'POST')
    return NextResponse.next();
  const token = req.cookies.get('wikijs_token')?.value;
  if (token) {
    const response = await fetch('http://127.0.0.1:3211/graphql', {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({query: '{users{profile{id}}}'}),
    });
    if (Number((await response.json()).data?.users?.profile?.id) === 1) {
      const res = NextResponse.next();
      res.headers.set('Cache-Control', 'private, no-store');
      return res;
    }
  }
  return new NextResponse(`<!doctype html><html lang="ko"><meta charset="utf-8">
<link rel="icon" href="/icon.svg"><title>카이위키 이전 검토</title><style>body{max-width:26rem;margin:12vh auto;padding:2rem;font:16px system-ui}input,button{box-sizing:border-box;width:100%;padding:12px;margin-top:12px}button{background:#0645ad;color:white;border:none}</style>
<h1>카이위키 이전 검토</h1><form><label>테스트 관리자 비밀번호<input type="password" required autocomplete="current-password"></label>
<button>로그인</button><p role="alert"></p></form>
<script>document.querySelector('form').onsubmit=async e=>{e.preventDefault();
const r=await fetch('/api/wiki/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'preview@example.invalid',password:document.querySelector('input').value})});
if(r.ok)location.reload();else document.querySelector('p').textContent='테스트 비밀번호를 확인해 주세요.'}</script></html>`,
  { status:401,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'} });
}
