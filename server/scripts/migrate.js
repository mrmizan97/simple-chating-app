/**
 * Runs sequelize migrations after ensuring all migration files are .cjs
 * (required because package.json has "type": "module")
 *
 * Usage:
 *   node scripts/migrate.js          → db:migrate
 *   node scripts/migrate.js undo     → db:migrate:undo
 *   node scripts/migrate.js undo:all → db:migrate:undo:all
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, '..', 'migrations');

// Auto-rename any .js migration files to .cjs
const files = fs.readdirSync(migrationsDir);
for (const file of files) {
  if (file.endsWith('.js') && !file.endsWith('.cjs')) {
    const oldPath = path.join(migrationsDir, file);
    const newPath = path.join(migrationsDir, file.replace('.js', '.cjs'));
    fs.renameSync(oldPath, newPath);
    console.log(`Auto-renamed: ${file} → ${file.replace('.js', '.cjs')}`);
  }
}

// Determine command
const arg = process.argv[2];
let cmd = 'npx sequelize-cli db:migrate';
if (arg === 'undo') cmd = 'npx sequelize-cli db:migrate:undo';
if (arg === 'undo:all') cmd = 'npx sequelize-cli db:migrate:undo:all';

// Run
execSync(cmd, {
  cwd: path.join(__dirname, '..'),
  stdio: 'inherit',
});
