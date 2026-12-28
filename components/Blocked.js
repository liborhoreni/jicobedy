import styles from '@/styles/Advisor.module.css';

const LINKS = [
  ['menicka.cz', 'https://www.menicka.cz/brno.html'],
  ['Kancl Bistro na Facebooku', 'https://www.facebook.com/p/KANCL-bistro-100089043302243/'],
  ['QWERTY na Facebooku', 'https://www.facebook.com/QwertyRestaurant/'],
  ['Jídelna CEITEC', 'https://www.cookpoint.cz/'],
  ['Bistro 22', 'https://bistro22.cz/'],
  ["Jean Paul's", 'https://www.jpbistro.cz/technologicky-park/'],
];

export default function Blocked({ until, note }) {
  const end = new Date(until).toLocaleString('cs-CZ', {
    timeZone: 'Europe/Prague', weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  return (
    <main className={styles.blocked}>
      <svg className={styles.blockedArt} viewBox="0 0 160 120" role="img" aria-label="Prázdný talíř">
        <ellipse cx="80" cy="104" rx="56" ry="7" fill="#e7e5e4" />
        <circle cx="80" cy="58" r="44" fill="#fff" stroke="#d6d3d1" strokeWidth="3" />
        <circle cx="80" cy="58" r="29" fill="#fafaf9" stroke="#e7e5e4" strokeWidth="2" />
        <path d="M66 52h6M88 52h6M68 70q12-9 24 0" fill="none" stroke="#78716c" strokeWidth="3" strokeLinecap="round" />
        <path d="M18 24v20M12 24v14q0 6 6 6t6-6V24M18 44v50M142 24q-9 8-8 30h8zM142 54v40" fill="none" stroke="#a8a29e" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h1>Na týden máš s JIC obědy utrum</h1>
      <p>Ptát se tu dá jen na jídlo, a to dvakrát neklaplo. Znovu se uvidíme v&nbsp;{end}.</p>
      {note && <p className={styles.blockedNote}>{note}</p>}
      <p>Do té doby si menu hledej po svém:</p>
      <ul>
        {LINKS.map(([name, url]) => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{name}</a></li>)}
      </ul>
    </main>
  );
}
