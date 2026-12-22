// Saves a copy of your store's data as JSON files in backups/<date>/ (kept out of git on purpose).
//
//   npm run backup      (it asks for your email and password; the password stays hidden while you type)
//
// Sign in as the OWNER: the owner is the only one who can see every sale. The password is used for
// this one run and is never written to a file. BACKUP_EMAIL and BACKUP_PASSWORD also work, for a scheduled run.
import { createClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env).');

let hidden = false;
const screen = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output: screen, terminal: process.stdin.isTTY });
const email = process.env.BACKUP_EMAIL || (await prompt.question('Owner email: ')).trim();
let password = process.env.BACKUP_PASSWORD;
if (!password) {
  process.stdout.write('Password (hidden): ');
  hidden = true;
  password = await prompt.question('');
  hidden = false;
  process.stdout.write('\n');
}
prompt.close();
if (!email || !password) throw new Error('The backup needs your email and password.');

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
if (signInError) throw new Error(`Sign-in failed: ${signInError.message}`);

// Listed column by column where the database hides some (invite_code, next_receipt_no).
const TABLES = [
  ['stores', 'id, name, tagline, address, phone, tax_rate, receipt_footer, currency, time_zone, allow_cashier_utang, count_stock, created_at', ['id']],
  ['store_members', 'store_id, user_id, role, joined_at', ['store_id', 'user_id']],
  ['profiles', '*', ['id']],
  ['categories', '*', ['id']],
  ['products', '*', ['id']],
  ['customers', '*', ['id']],
  ['sales', '*', ['id']],
  ['sale_items', '*', ['id']],
  ['customer_tab_entries', '*', ['id']],
  ['price_history', '*', ['id']],
  ['stock_history', '*', ['id']],
];

const day = new Date().toLocaleDateString('en-CA'); // this computer's date, as YYYY-MM-DD
const dir = `backups/${day}`;
await mkdir(dir, { recursive: true });

for (const [table, columns, order] of TABLES) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let query = supabase.from(table).select(columns);
    for (const column of order) query = query.order(column); // a fixed order, so pages never overlap
    const { data, error } = await query.range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  await writeFile(`${dir}/${table}.json`, JSON.stringify(rows, null, 2));
  console.log(`${table}: ${rows.length} rows`);
}
console.log(`\nSaved to ${dir}/. Copy that folder somewhere safe (a USB drive or cloud drive), not into git.`);
// 'local' ends only this login. Without it, the owner's phone would be logged out too.
await supabase.auth.signOut({ scope: 'local' });
