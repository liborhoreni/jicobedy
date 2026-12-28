// Nastavení upozornění e-mailem. Spouští Libor sám; klíč jde ze schránky rovnou do Vercelu a nikde se nevypisuje.
import { createInterface } from 'node:readline/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { sendAlert } from '../lib/alert.js';

const io = createInterface({ input: process.stdin, output: process.stdout });
console.log('\nNastavení e-mailů pro JIC obědy\n');
const email = (await io.question('Kam mají upozornění chodit? Napiš e-mail a stiskni Enter: ')).trim();
if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) {
  console.log('Tohle nevypadá jako e-mail. Nic se nezměnilo, spusť pomocníka znovu.');
  process.exit(1);
}

let key;
while (true) {
  await io.question('\nV Mailgunu zkopíruj nový klíč, vrať se sem a stiskni Enter: ');
  key = execFileSync('pbpaste', { encoding: 'utf8' }).trim();
  if (!/^[\w-]{30,100}$/.test(key)) {
    console.log('Ve schránce není klíč. Zkopíruj ho v Mailgunu znovu.');
    continue;
  }
  Object.assign(process.env, { MAILGUN_API_KEY: key, ALERT_EMAIL: email });
  try {
    await sendAlert({ subject: 'JIC obědy: zkouška e-mailu', lines: ['Klíč funguje, upozornění budou chodit na tuto adresu.'] });
    break;
  } catch (e) {
    console.log(`${e.message}. Zkontroluj, že je to klíč domény pozitivni-zpravy.cz, a zkopíruj ho znovu.`);
  }
}
console.log('Klíč funguje, zkušební e-mail odeslán. Ukládám na Vercel…');

for (const [name, value, kind] of [['MAILGUN_API_KEY', key, '--sensitive'], ['ALERT_EMAIL', email, '--sensitive']]) {
  const r = spawnSync('vercel', ['env', 'add', name, 'production', '--value', value, kind, '--force', '--yes'], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.log(`${name} se nepodařilo uložit:\n${`${r.stderr || r.error?.message}`.replaceAll(value, '***').slice(0, 600)}`);
    process.exit(1);
  }
  console.log(`✓ ${name} uloženo`);
}
execFileSync('pbcopy', { input: '' }); // klíč nezůstane ve schránce
console.log('\nHotovo. Okno můžeš zavřít a v Claude Code napsat „nasaď“.\n');
process.exit(0);
