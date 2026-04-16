/**
 * SSL Certificate Generator for Mobile Local Browser Testing
 *
 * Generates self-signed SSL certificates in ./certs/ folder.
 * These certs are used by https-dev.js to serve the app over HTTPS,
 * which is required for camera/microphone access on mobile browsers.
 *
 * Run once: node generate-cert.js
 * Output: ./certs/key.pem, ./certs/cert.pem
 */
const crypto = require('crypto');
const fs = require('fs');

// Generate self-signed cert using Node.js crypto
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
});

const cert = crypto.X509Certificate ? generateWithX509() : generateManual();

function generateManual() {
  // Fallback: use openssl via child_process with proper escaping
  const { execSync } = require('child_process');

  // Write a config file to avoid escaping issues
  const config = `
[req]
default_bits = 2048
prompt = no
default_md = sha256
distinguished_name = dn
x509_extensions = v3_req

[dn]
CN = localhost

[v3_req]
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
IP.1 = 192.168.1.28
IP.2 = 127.0.0.1
`;

  fs.writeFileSync('./certs/openssl.cnf', config);

  execSync(
    'openssl req -x509 -newkey rsa:2048 -keyout ./certs/key.pem -out ./certs/cert.pem -days 365 -nodes -config ./certs/openssl.cnf',
    { stdio: 'inherit' }
  );

  fs.unlinkSync('./certs/openssl.cnf');
  console.log('Certificates generated in ./certs/');
}

function generateWithX509() {
  generateManual(); // X509Certificate API doesn't create certs, use openssl
}

generateManual();
