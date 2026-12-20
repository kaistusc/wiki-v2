const WIKI_API = process.env.WIKI_API!;
type WikiUserProfile = {
  id: number | null;
  name: string | null;
  email: string | null;
};

export async function fetchWikiUserProfile(jwt: string): Promise<WikiUserProfile | null> {
  const profileQueries = [
    `
    query {
      users {
        profile {
          id
          name
          email
        }
      }
    }
    `,
    `
    query {
      users {
        current {
          id
          name
          email
        }
      }
    }
    `,
  ];

  for (const query of profileQueries) {
    try {
      const res = await fetch(WIKI_API, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
        },
        cache: 'no-store',
        body: JSON.stringify({ query }),
      });

      const json = await res.json();

      if (json?.errors?.length) {
        console.warn('[wiki profile] query failed:', json.errors);
        continue;
      }

      const profile = json?.data?.users?.profile ?? json?.data?.users?.current;

      if (profile) {
        return {
          id: profile.id ?? null,
          name: profile.name ?? null,
          email: profile.email ?? null,
        };
      }
    } catch (error) {
      console.warn('[wiki profile] request failed:', error);
    }
  }

  return null;
}
