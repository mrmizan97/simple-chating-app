/**
 * HTTPS Proxy for Mobile Local Browser Testing
 *
 * Mobile browsers require HTTPS for camera/microphone access (getUserMedia).
 * This file creates two HTTPS proxy servers using self-signed certificates:
 *   - Port 3443: Proxies Next.js frontend (localhost:3000)
 *   - Port 3444: Proxies backend API + Socket.IO (localhost:3001)
 *
 * Prerequisites:
 *   1. Generate certs first: node generate-cert.js
 *   2. Start frontend: npx next dev -H 0.0.0.0
 *   3. Start backend: cd server && npm run dev
 *   4. Start this proxy: node https-dev.js
 *
 * On mobile phone (same WiFi):
 *   1. Visit https://<your-ip>:3444 -> Accept certificate warning
 *   2. Visit https://<your-ip>:3443 -> Accept certificate warning -> Use app
 *
 * Camera, microphone, and video calls will work over HTTPS.
 */
const https = require('https');
const http = require('http');
const fs = require('fs');

const key = fs.readFileSync('./certs/key.pem');
const cert = fs.readFileSync('./certs/cert.pem');

function proxyRequest(req, res, port) {
  const options = {
    hostname: '127.0.0.1',
    port,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: `127.0.0.1:${port}` },
  };

  const proxy = http.request(options, (proxyRes) => {
    const headers = { ...proxyRes.headers, 'access-control-allow-origin': '*' };
    res.writeHead(proxyRes.statusCode, headers);
    proxyRes.pipe(res);
  });

  proxy.on('error', () => {
    res.writeHead(502);
    res.end(`Service on port ${port} not running`);
  });

  req.pipe(proxy);
}

function proxyUpgrade(req, socket, head, port) {
  const options = {
    hostname: '127.0.0.1',
    port,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: `127.0.0.1:${port}` },
  };

  const proxy = http.request(options);
  proxy.on('upgrade', (proxyRes, proxySocket) => {
    socket.write(
      `HTTP/1.1 101 ${proxyRes.statusMessage || 'Switching Protocols'}\r\n` +
      Object.entries(proxyRes.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
      '\r\n\r\n'
    );
    proxySocket.pipe(socket);
    socket.pipe(proxySocket);
  });
  proxy.on('error', () => socket.end());
  proxy.end();
}

// Frontend HTTPS proxy (port 3443 -> Next.js 3000)
const frontendServer = https.createServer({ key, cert }, (req, res) => {
  proxyRequest(req, res, 3000);
});
frontendServer.on('upgrade', (req, socket, head) => {
  proxyUpgrade(req, socket, head, 3000);
});
frontendServer.listen(3443, '0.0.0.0', () => {
  console.log('  Frontend HTTPS: https://192.168.1.28:3443');
});

// API HTTPS proxy (port 3444 -> Backend 3001)
const apiServer = https.createServer({ key, cert }, (req, res) => {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'access-control-allow-headers': 'Content-Type,Authorization',
    });
    res.end();
    return;
  }
  proxyRequest(req, res, 3001);
});
apiServer.on('upgrade', (req, socket, head) => {
  proxyUpgrade(req, socket, head, 3001);
});
apiServer.listen(3444, '0.0.0.0', () => {
  console.log('  API HTTPS:      https://192.168.1.28:3444');
  console.log('');
  console.log('  On phone:');
  console.log('  1. Visit https://192.168.1.28:3444 -> Accept cert');
  console.log('  2. Visit https://192.168.1.28:3443 -> Accept cert -> Use app');
  console.log('');
});
