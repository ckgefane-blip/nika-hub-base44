/* Shared test helper — get the owner's console cookie the way a person does.
 *
 * rc.77: a request with no local session gets the branded splash and the
 * owner sign-in from '/', never a console token. A fresh test database has
 * no owner account, so a suite first creates one (POST /api/auth/setup) —
 * or signs in when it already exists — and only then reads '/' for the
 * nika_console cookie. Nothing about the app's gate is bypassed.
 */
export const TEST_OWNER = 'owner';
export const TEST_PASSWORD = 'rc77-test-owner-pass';

export function cookieFrom(res, name) {
  const all = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  const re = new RegExp('(?:^|,\\s*)' + name + '=([^;]+)');
  for (const c of all) {
    const m = String(c).match(re);
    if (m) return name + '=' + m[1];
  }
  return null;
}

/* Create the local owner account, or sign in when one already exists.
   Returns the nika_session cookie, or null. */
export async function ownerSession(origin, fetchImpl = fetch) {
  for (const path of ['/api/auth/setup', '/api/auth/login']) {
    const r = await fetchImpl(origin + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: TEST_OWNER, password: TEST_PASSWORD }),
    });
    if (r.ok) return cookieFrom(r, 'nika_session');
  }
  return null;
}

/* The signed-in home page: { page, html, consoleCookie, session }.
   Falls back to the plain response when '/' already carries a token. */
export async function signedInHome(origin, fetchImpl = fetch) {
  const first = await fetchImpl(origin + '/');
  const firstHtml = await first.text();
  const direct = cookieFrom(first, 'nika_console');
  if (direct) return { page: first, html: firstHtml, consoleCookie: direct, session: null };
  const session = await ownerSession(origin, fetchImpl);
  if (!session) return { page: first, html: firstHtml, consoleCookie: null, session: null };
  const page = await fetchImpl(origin + '/', { headers: { cookie: session } });
  return { page, html: await page.text(), consoleCookie: cookieFrom(page, 'nika_console'), session };
}
