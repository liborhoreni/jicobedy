import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import s from '@/styles/Redakce.module.css';

const LABEL = { jidlo: 'jídlo', nejasne: 'nejasné', mimo_tema: 'mimo téma', utok: 'pokus o hack', odmitnuto: 'odmítnuto', chyba: 'chyba' };
const ALLERGENS = ['', 'lepek', 'korýši', 'vejce', 'ryby', 'arašídy', 'sója', 'mléko', 'ořechy', 'celer', 'hořčice', 'sezam', 'oxid siřičitý', 'vlčí bob', 'měkkýši'];
const isBad = (c) => c === 'utok' || c === 'mimo_tema' || c === 'odmitnuto';
const when = (t) => new Date(t).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Nepovedlo se');
}

function Login({ onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  return (
    <form className={s.login} onSubmit={async e => {
      e.preventDefault();
      try { await post('/api/admin/login', { password }); onDone(); } catch (err) { setError(err.message); }
    }}>
      <h1>Redakce JIC obědů</h1>
      <label htmlFor="heslo">Heslo</label>
      <input id="heslo" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
      <button>Přihlásit</button>
      {error && <p className={s.bad}>{error}</p>}
    </form>
  );
}

function Host({ id, state, reload }) {
  const [note, setNote] = useState(state.note || '');
  const [msg, setMsg] = useState('');
  const act = async (action, extra) => {
    try {
      await post('/api/admin/akce', { host: id, action, ...extra });
      setMsg(action === 'vzkaz' ? 'Vzkaz uložen, ukáže se při další návštěvě.' : 'Hotovo');
      reload();
    } catch (e) { setMsg(e.message); }
  };
  return (
    <div className={s.host}>
      <input aria-label="Vzkaz pro tohoto člověka" value={note} maxLength={300} placeholder="Vzkaz jen pro tohoto člověka" onChange={e => setNote(e.target.value)} />
      <button onClick={() => act('vzkaz', { note })}>Uložit vzkaz</button>
      {state.blockedUntil
        ? <button onClick={() => act('odblokovat')}>Odblokovat (do {when(state.blockedUntil)})</button>
        : <button onClick={() => act('zablokovat')}>Zablokovat na týden</button>}
      {msg && <span role="status">{msg}</span>}
    </div>
  );
}

function MailTest() {
  const [msg, setMsg] = useState('');
  const send = async () => {
    setMsg('Posílám…');
    try {
      await post('/api/admin/akce', { action: 'zkusebni-email' });
      setMsg('Odesláno, podívej se do pošty.');
    } catch (e) { setMsg(e.message); }
  };
  return (
    <div className={s.host}>
      <span>Když v pondělí dopoledne někde chybí menu a nemají zavřeno, přijde e-mail.</span>
      <button onClick={send}>Poslat zkušební e-mail</button>
      {msg && <span role="status">{msg}</span>}
    </div>
  );
}

export default function Redakce() {
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('loading');
  const [onlyBad, setOnlyBad] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/data');
    if (res.status === 401) return setMode('login');
    if (!res.ok) return setMode('error');
    setData(await res.json());
    setMode('ready');
  }, []);
  useEffect(() => { load().catch(() => setMode('error')); }, [load]);

  const head = <Head><title>Redakce JIC obědů</title><meta name="robots" content="noindex" /><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>;
  if (mode === 'login') return <>{head}<Login onDone={load} /></>;
  if (mode !== 'ready') return <>{head}<p className={s.page}>{mode === 'error' ? 'Data se nepodařilo načíst.' : 'Načítám…'}</p></>;

  const { log, hosts, favorites, filters, weeks, collection, spentToday } = data;
  const rows = onlyBad ? log.filter(r => isBad(r.category)) : log;
  // Lidé nemají jména, jen pořadí podle první zmínky v záznamu.
  const order = [...new Set([...log].reverse().map(r => r.host))];
  const filterRows = [{ name: 'maso', count: filters.meat }, ...filters.allergens.map(a => ({ name: ALLERGENS[a.name], count: a.count }))].sort((a, b) => b.count - a.count);
  const sum = (c, prefix) => Object.entries(c).filter(([k]) => k.startsWith(prefix)).reduce((n, [, v]) => n + Number(v), 0);

  return (
    <div className={s.page}>
      {head}
      <h1>Redakce JIC obědů</h1>

      <section>
        <h2>Sběr menu</h2>
        <p>{collection.at ? `Naposledy ${when(collection.at)}` : 'Zatím neproběhl'}</p>
        <ul className={s.plain}>
          {collection.restaurants.map(r => (
            <li key={r.name}><b>{r.name}</b> {r.error ? <span className={s.bad}>chyba: {r.error}</span> : r.closure || (r.ok ? 'v pořádku' : <span className={s.bad}>bez menu</span>)}{r.warning && <span className={s.bad}> (bez alergenů: {r.warning})</span>}</li>
          ))}
        </ul>
        <MailTest />
      </section>

      <section>
        <h2>Co lidi píšou poradci</h2>
        <p>Dnešní útrata {spentToday.toFixed(2)} USD z denního stropu 1 USD.</p>
        <label className={s.check}><input type="checkbox" checked={onlyBad} onChange={e => setOnlyBad(e.target.checked)} /> Jen mimo téma a pokusy o hack</label>
        {rows.length === 0 ? <p>Zatím nic.</p> : (
          <div className={s.scroll}>
            <table>
              <thead><tr><th>Kdy</th><th>Kdo</th><th>Dotaz</th><th>Druh</th><th>Odpověď</th></tr></thead>
              <tbody>
                {rows.map(r => ({ ...r, key: `${r.at}-${r.host}` })).map(r => (
                  <tr key={r.key} className={isBad(r.category) ? s.badRow : ''}>
                    <td>{when(r.at)}</td>
                    <td><button className={s.link} aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>Host {order.indexOf(r.host) + 1}{hosts[r.host]?.blockedUntil ? ' (blok)' : ''}{hosts[r.host]?.note ? ' (vzkaz)' : ''}</button></td>
                    <td>{r.question}{open === r.key && hosts[r.host] && <Host id={r.host} state={hosts[r.host]} reload={load} />}</td>
                    <td>{LABEL[r.category] || r.category}</td>
                    <td>{r.message}{r.picks?.length > 0 && <small>{r.picks.join(', ')}</small>}{r.blocked && <small className={s.bad}>zablokováno na týden</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2>Po týdnech</h2>
        <div className={s.scroll}>
          <table>
            <thead><tr><th>Týden od</th><th>Srdíčka</th><th>Filtr maso</th><th>Filtr alergeny</th><th>Dotazy k jídlu</th><th>Mimo téma</th><th>Hack</th></tr></thead>
            <tbody>
              {weeks.map(({ week, counts: c }) => (
                <tr key={week}><td>{week.split('-').reverse().map(Number).join('. ')}</td><td>{sum(c, 'srdicko')}</td><td>{sum(c, 'maso')}</td><td>{sum(c, 'alergen:')}</td><td>{sum(c, 'rada:jidlo')}</td><td>{sum(c, 'rada:mimo_tema')}</td><td>{sum(c, 'rada:utok')}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className={s.columns}>
        <section>
          <h2>Filtry celkem</h2>
          <ul className={s.counts}>{filterRows.map(f => <li key={f.name}><span>{f.name}</span><b>{f.count}</b></li>)}</ul>
        </section>
        <section>
          <h2>Srdíčka celkem ({favorites.reduce((n, f) => n + f.count, 0)})</h2>
          <ul className={s.counts}>{favorites.slice(0, 30).map(f => <li key={f.name}><span>{f.name}</span><b>{f.count}</b></li>)}</ul>
        </section>
      </div>
    </div>
  );
}
