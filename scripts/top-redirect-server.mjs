import http from 'node:http';
import https from 'node:https';

const HOST = '127.0.0.1';
const PORT = 7755;

const server = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://127.0.0.1');

  if (u.pathname.startsWith('/from-top') || u.pathname === '/') {
    res.writeHead(302, {
      Location: '/chat?session=agent:top:main',
      'Cache-Control': 'no-store'
    });
    return res.end();
  }

  if (u.pathname.startsWith('/from-chat')) {
    const sess = u.searchParams.get('session') || '';
    if (!sess.startsWith('agent:top:')) {
      res.writeHead(302, {
        Location: '/top',
        'Cache-Control': 'no-store'
      });
      return res.end();
    }

    const sub = u.pathname.slice('/from-chat'.length);
    const targetPath = '/chat' + sub + u.search;
    const proxyReq = https.request(
      {
        hostname: '127.0.0.1',
        port: 7753,
        path: targetPath,
        method: req.method,
        headers: { ...req.headers, host: req.headers.host || '127.0.0.1:7753' },
        rejectUnauthorized: false
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
        proxyRes.pipe(res);
      }
    );
    proxyReq.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end('Bad Gateway');
      }
    });
    return req.pipe(proxyReq);
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

server.listen(PORT, HOST, () => {
  console.log(`TOP_REDIRECT_LISTENING=http://${HOST}:${PORT}`);
});
