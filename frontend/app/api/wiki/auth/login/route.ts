import { devMode } from '@/lib/siteMode';
import { NextResponse } from 'next/server';

import { fetchWikiUserProfile } from '@/lib/wikiProfile';

const WIKI_API = process.env.WIKI_API!;
const WIKI_AUTH_STRATEGY = process.env.WIKI_AUTH_STRATEGY ?? 'local';

type WikiLoginResponse = {
  data?: {
    authentication?: {
      login?: {
        responseResult?: {
          succeeded: boolean;
          message?: string;
          errorCode?: number;
          slug?: string;
        };
        jwt?: string;
        mustChangePwd?: boolean;
        mustProvideTFA?: boolean;
        continuationToken?: string;
      };
    };
  };
  errors?: {
    message: string;
  }[];
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    let { username, password } = body;
    if (devMode) {
      const handle = String(body.username || '')
        .toLowerCase()
        .trim();
      username = handle + '@participant.invalid';
      if (
        !/^[a-z0-9_]{3,24}$/.test(handle) ||
        typeof password !== 'string' ||
        password.length < 10 ||
        Buffer.byteLength(password) > 72 ||
        password.includes('\0')
      )
        return NextResponse.json(
          {
            message:
              '아이디는 영문 소문자·숫자·밑줄 3~24자, 비밀번호는 10자 이상 72바이트 이하입니다.',
          },
          { status: 400 }
        );
      const { pool } = await import('@/lib/db');
      if (body.register === true) {
        try {
          await pool.query('SELECT register_participant($1,$2)', [handle, password]);
        } catch (e) {
          return NextResponse.json(
            {
              message:
                (e as { code?: string }).code === '23505'
                  ? '이미 사용 중인 아이디입니다.'
                  : '계정을 만들 수 없습니다.',
            },
            { status: 409 }
          );
        }
      }
    }
    if (!username || !password) {
      return NextResponse.json({ message: '아이디와 비밀번호를 입력해주세요.' }, { status: 400 });
    }

    const wikiRes = await fetch(WIKI_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify({
        query: `
          mutation Login(
            $username: String!
            $password: String!
            $strategy: String!
          ) {
            authentication {
              login(
                username: $username
                password: $password
                strategy: $strategy
              ) {
                responseResult {
                  succeeded
                  message
                  errorCode
                  slug
                }
                jwt
                mustChangePwd
                mustProvideTFA
                continuationToken
              }
            }
          }
        `,
        variables: {
          username,
          password,
          strategy: WIKI_AUTH_STRATEGY,
        },
      }),
    });

    const json = (await wikiRes.json()) as WikiLoginResponse;

    if (json.errors?.length) {
      console.error('[wiki login] GraphQL request failed', wikiRes.status);

      return NextResponse.json(
        {
          message: json.errors[0]?.message ?? '로그인 요청에 실패했습니다.',
        },
        { status: 500 }
      );
    }

    const login = json.data?.authentication?.login;
    const result = login?.responseResult;

    if (!result?.succeeded || !login?.jwt) {
      return NextResponse.json(
        {
          message: result?.message ?? '로그인에 실패했습니다.',
        },
        { status: 401 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      message: result.message ?? '로그인되었습니다.',
      mustChangePwd: login.mustChangePwd ?? false,
      mustProvideTFA: login.mustProvideTFA ?? false,
    });

    res.cookies.set('wikijs_token', login.jwt, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });

    const profile = await fetchWikiUserProfile(login.jwt);

    const displayName = profile?.name || username;
    const displayEmail = profile?.email || username;
    const userId = profile?.id ? String(profile.id) : '';

    res.cookies.set('wikijs_username', displayName, {
      httpOnly: false,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });

    res.cookies.set('wikijs_user_email', displayEmail, {
      httpOnly: false,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });

    if (userId) {
      res.cookies.set('wikijs_user_id', userId, {
        httpOnly: false,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 12,
      });
    }

    return res;
  } catch {
    console.error('[wiki login] failed');

    return NextResponse.json(
      {
        message: '로그인 처리 중 오류가 발생했습니다.',
      },
      { status: 500 }
    );
  }
}
