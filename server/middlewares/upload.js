import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const storage = multer.diskStorage({
  destination: path.join(__dirname, '..', 'uploads', 'avatars'),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `avatar-${req.user.id}-${Date.now()}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only JPEG, PNG, GIF, and WebP images are allowed'), false);
  }
};

export const uploadAvatar = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
}).single('avatar');

// ─── Voice messages ─────────────────────────────────────────────────────────
// Browser MediaRecorder produces WebM/Opus by default; iOS Safari sometimes
// gives us mp4. Accept the common ones plus generic wav for native clients.
const audioStorage = multer.diskStorage({
  destination: path.join(__dirname, '..', 'uploads', 'audio'),
  filename: (req, file, cb) => {
    // Pick a sensible extension from the mime since MediaRecorder blobs often
    // arrive with originalname "blob".
    const extByMime = {
      'audio/webm': '.webm',
      'audio/ogg': '.ogg',
      'audio/mpeg': '.mp3',
      'audio/mp3': '.mp3',
      'audio/mp4': '.m4a',
      'audio/wav': '.wav',
      'audio/x-wav': '.wav',
    };
    const ext = extByMime[file.mimetype] || path.extname(file.originalname) || '.webm';
    cb(null, `voice-${req.user.id}-${Date.now()}${ext}`);
  },
});

const audioFilter = (req, file, cb) => {
  const allowed = [
    'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3',
    'audio/mp4', 'audio/wav', 'audio/x-wav',
  ];
  if (allowed.includes(file.mimetype)) cb(null, true);
  else cb(new Error(`Unsupported audio type: ${file.mimetype}`), false);
};

export const uploadAudio = multer({
  storage: audioStorage,
  fileFilter: audioFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB — ~5 minutes of Opus
}).single('audio');
