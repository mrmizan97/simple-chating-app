/**
 * Voice messages — verifies the audio upload route stores a row with
 * attachmentType='audio' and broadcasts a direct_message socket event.
 * Transcription is best-effort and depends on GROQ_API_KEY, so we don't
 * assert on `transcript` here — only on the audio bubble itself.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import request from 'supertest';
import {
  setupTestEnv, cleanupTestEnv, getApp, getToken, getUserData,
  connectSocket, waitForConnect, waitForEvent,
} from './helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'silence.webm');

beforeAll(async () => {
  await setupTestEnv();
  // Tiny synthetic WebM blob — enough for multer to accept it. Real audio
  // isn't needed because we only assert on metadata and socket fan-out.
  fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
  fs.writeFileSync(FIXTURE, Buffer.from([
    0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81,
    0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81,
    0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x88,
    0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02,
    0x42, 0x85, 0x81, 0x02,
  ]));
});

afterAll(async () => {
  await cleanupTestEnv();
  try { fs.unlinkSync(FIXTURE); } catch {}
});

describe('Voice message upload', () => {
  test('POST /messages/audio creates an audio message and broadcasts it', async () => {
    const app = getApp();
    const socketB = connectSocket('bob');
    await waitForConnect(socketB);

    const got = waitForEvent(socketB, 'direct_message');

    const res = await request(app)
      .post('/api/auth/messages/audio')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .field('receiverId', String(getUserData('bob').id))
      .attach('audio', FIXTURE, { contentType: 'audio/webm' });

    expect(res.status).toBe(201);
    expect(res.body.message.attachmentType).toBe('audio');
    expect(res.body.message.attachmentPath).toMatch(/^\/uploads\/audio\//);
    expect(res.body.message.content).toBeNull();

    const broadcast = await got;
    expect(broadcast.id).toBe(res.body.message.id);
    expect(broadcast.attachmentType).toBe('audio');

    socketB.disconnect();
  });

  test('rejects upload without audio file', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/auth/messages/audio')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .field('receiverId', String(getUserData('bob').id));
    expect(res.status).toBe(400);
  });

  test('rejects upload without target', async () => {
    const app = getApp();
    const res = await request(app)
      .post('/api/auth/messages/audio')
      .set('Authorization', `Bearer ${getToken('alice')}`)
      .attach('audio', FIXTURE, { contentType: 'audio/webm' });
    expect(res.status).toBe(400);
  });
});
