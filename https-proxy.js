const https = require('https');
const fs = require('fs');
const { createProxyServer } = require('http-proxy');

const proxy = createProxyServer({});

const server = https.createServer(
  {
    key: fs.readFileSync('./certs/key.pem'),
    cert: fs.readFileSync('./certs/cert.pem'),
  },
  (req, res) => {
    proxy.web(req, res, { target: 'http://localhost:3000' });
  }
);

server.on('upgrade', (req, socket, head) => {
  proxy.ws(req, socket, head, { target: 'http://localhost:3000' });
});

server.listen(3443, '0.0.0.0', () => {
  console.log('HTTPS proxy running on https://0.0.0.0:3443 -> http://localhost:3000');
});
