export default function middleware(req) {
  const host = req.headers.get('host') || '';
  const url = new URL(req.url);
  if ((host.startsWith('adilielsoncorretor.') || host.startsWith('adilielson.')) && url.pathname === '/') {
    url.pathname = '/adilielson.html';
    return new Response(null, { headers: { 'x-middleware-rewrite': url.toString() } });
  }
}
export const config = { matcher: '/' };
