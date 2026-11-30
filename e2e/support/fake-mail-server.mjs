// A stand-in for Resend's HTTP API, for the e2e suite. The API sends its emails here (so the real
// mailer code runs), and tests read them back with GET /messages?to=<address>.
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 3101);
const messages = [];

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  const reply = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  if (req.method === 'GET' && url.pathname === '/health') return reply(200, { ok: true });

  if (req.method === 'GET' && url.pathname === '/messages') {
    const to = url.searchParams.get('to')?.toLowerCase();
    return reply(
      200,
      messages.filter((m) => !to || m.to.some((address) => address.toLowerCase() === to)),
    );
  }

  if (req.method === 'POST' && url.pathname === '/emails') {
    if (!req.headers.authorization?.startsWith('Bearer ')) {
      return reply(401, { message: 'Missing API key' });
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      messages.push(JSON.parse(body));
      reply(200, { id: `fake-${messages.length}` });
    });
    return undefined;
  }
  return reply(404, { message: 'Not found' });
});

server.listen(port, () => console.log(`Fake mail server on :${port}`));
