import {createHash, randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const [input, address, target = '--local'] = process.argv.slice(2);
const email = input?.trim().toLowerCase();
let url;
try {
  url = new URL(address);
} catch {}
if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !url || url.username || url.password ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) ||
    !['--local', '--remote'].includes(target)) {
  console.error('Usage: node scripts/admin-invite.js EMAIL APP_URL --local|--remote');
  process.exit(1);
}
const code = randomBytes(32).toString('hex');
const digest = createHash('sha256').update(code).digest('hex');
const escaped = email.replaceAll("'", "''");
const sql = `
  INSERT INTO invites(hash,expires,role,email)
  SELECT '${digest}',unixepoch()+86400,'admin','${escaped}'
  WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='admin' OR email='${escaped}')
    AND NOT EXISTS (SELECT 1 FROM invites WHERE role='admin' AND expires>unixepoch() AND used_by IS NULL);
  SELECT EXISTS (SELECT 1 FROM invites WHERE hash='${digest}') AS created;
`;
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB',
  target, '--json', '--command', sql], {encoding: 'utf8'});
if (result.status !== 0) {
  console.error('Admin invitation could not be created. Check the migration, database access, and Wrangler authentication.');
  process.exit(1);
}
if (JSON.parse(result.stdout).at(-1)?.results?.[0]?.created !== 1) {
  console.error('An administrator, an account with this email, or an unexpired administrator invitation already exists.');
  process.exit(1);
}
url.hash = new URLSearchParams({invite: code}).toString();
console.log(url.toString());
