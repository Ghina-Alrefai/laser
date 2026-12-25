/*
 * Adds a user who can sign in to the app, or changes an existing user's password.
 *   npm run add-user          → the real database on Cloudflare
 *   npm run add-user:local    → the local test database (npm run preview)
 * Asks for the name and the password in the terminal. Only a PBKDF2 hash of the password is stored.
 * Changing a password also signs that user out on every device.
 */
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import readline from 'node:readline';

const ITER = 100000;                       // must match server/lib.js (Workers allow at most 100000)
const target = process.argv.includes('--local') ? '--local' : '--remote';
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };

function ask(question, hidden = false) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Print the question, then hide what is typed.
      rl._writeToOutput = s => { if (!rl._shown) { rl.output.write(s); rl._shown = true; } else if (s.includes('\n')) rl.output.write('\n'); };
    }
    rl.question(question, a => { rl.close(); resolve(a); });
  });
}

const name = String(arg('--name') ?? await ask('اسم المستخدم (حروف إنجليزية صغيرة أو أرقام): ')).trim().toLowerCase();
if (!/^[a-z0-9._-]{2,32}$/.test(name)) { console.error('اسم غير صالح: استخدم من 2 إلى 32 حرفاً إنجليزياً صغيراً أو رقماً أو . _ -'); process.exit(1); }

let pass = arg('--password');
if (pass == null) {
  pass = await ask('كلمة السر (لن تظهر أثناء الكتابة): ', true);
  const again = await ask('أعد كتابة كلمة السر: ', true);
  if (pass !== again) { console.error('كلمتا السر غير متطابقتين.'); process.exit(1); }
}
if (pass.length < 8) { console.error('كلمة السر قصيرة: 8 أحرف على الأقل.'); process.exit(1); }

const salt = randomBytes(16).toString('hex');
const hash = pbkdf2Sync(pass, Buffer.from(salt, 'hex'), ITER, 32, 'sha256').toString('hex');
// name is validated above; salt and hash are hex: nothing here can break out of the SQL strings.
const sql = `INSERT INTO users (name, salt, hash, iter, created) VALUES ('${name}', '${salt}', '${hash}', ${ITER}, ${Date.now()}) ` +
  `ON CONFLICT(name) DO UPDATE SET salt = excluded.salt, hash = excluded.hash, iter = excluded.iter; ` +
  `DELETE FROM sessions WHERE name = '${name}';`;

const wrangler = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
try {
  execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'pro-laser-db', target, '--command', sql], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } });
} catch (e) {
  console.error('لم يُحفظ المستخدم. تأكد من تسجيل الدخول إلى Cloudflare (npx wrangler login) ومن إنشاء الجداول (npm run db:init).');
  process.exit(1);
}
console.log(`تم: يستطيع «${name}» الدخول الآن${target === '--local' ? ' (قاعدة التجربة المحلية)' : ''}.`);
