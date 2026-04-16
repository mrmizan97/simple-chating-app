/**
 * Creates a new migration file with .cjs extension.
 * Usage: npm run migration:create <name>
 * Example: npm run migration:create add-avatar-to-users
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, '..', 'migrations');

const name = process.argv[2];
if (!name) {
  console.error('Usage: npm run migration:create <name>');
  process.exit(1);
}

// Generate via sequelize-cli
execSync(`npx sequelize-cli migration:generate --name ${name}`, {
  cwd: path.join(__dirname, '..'),
  stdio: 'inherit',
});

// Rename .js → .cjs
const files = fs.readdirSync(migrationsDir);
for (const file of files) {
  if (file.endsWith('.js') && !file.endsWith('.cjs')) {
    const oldPath = path.join(migrationsDir, file);
    const newPath = path.join(migrationsDir, file.replace('.js', '.cjs'));
    fs.renameSync(oldPath, newPath);
    console.log(`Renamed: ${file} → ${file.replace('.js', '.cjs')}`);
  }
}
