import { useEffect, useRef, useState } from 'react';
import styles from '@/styles/Advisor.module.css';
import { writeStored } from '@/lib/stored';

const MAX = 300;

// Otevírá se tlačítkem "Chci poradit": jedno pole, odpověď poradce a nejvýš tři jídla.
export default function Advisor({ open, filter, onBlocked }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  useEffect(() => { if (open) input.current?.focus({ preventScroll: true }); }, [open]);

  async function ask(e) {
    e.preventDefault();
    if (busy || question.trim().length < 2) return;
    setBusy(true);
    setAnswer(null);
    try {
      writeStored('poradce', '1');
      const res = await fetch('/api/poradit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, filter }),
      });
      const data = await res.json();
      if (data.blockedUntil) return onBlocked(data.blockedUntil);
      setAnswer(res.ok ? data : { error: data.error });
    } catch {
      setAnswer({ error: 'Nepodařilo se spojit. Zkus to ještě jednou.' });
    } finally {
      setBusy(false);
    }
  }

  // Když je jídlo jen jedno, řekne všechno věta a karta by ji jen opakovala.
  const picks = answer?.picks || [];
  const cards = picks.length === 1 && picks[0].price && answer.message.includes(picks[0].price.match(/\d+/)[0]) ? [] : picks;

  return (
    <section id="poradce" className={styles.box} hidden={!open} aria-label="Chci poradit">
      <form className={styles.form} onSubmit={ask}>
        <label className={styles.label} htmlFor="chut">Na co máš chuť<span style={{ marginLeft: '0.08em' }}>?</span></label>
        <div className={styles.row}>
          <input
            id="chut"
            ref={input}
            className={styles.input}
            value={question}
            onChange={e => setQuestion(e.target.value)}
            maxLength={MAX}
            placeholder="kuře, něco zdravého, něco levného…"
            autoComplete="off"
            enterKeyHint="send"
          />
          <button className={styles.ask} disabled={busy || question.trim().length < 2}>
            {busy ? 'Vybírám…' : 'Poradit'}
          </button>
        </div>
      </form>

      <div aria-live="polite">
        {answer && (
          <div className={styles.answer}>
            <p className={answer.error ? styles.error : styles.message}>{answer.error || answer.message}</p>
            {answer.warning && <p className={styles.warning}>{answer.warning}</p>}
            {cards.length > 0 && (
              <ul className={styles.picks}>
                {cards.map((p, i) => (
                  <li key={i} className={styles.pick}>
                    <span className={styles.pickName}>{p.name}</span>
                    <span className={styles.pickPlace}>{p.restaurant}</span>
                    <span className={styles.pickPrice}>{p.price || 'cena neuvedena'}</span>
                  </li>
                ))}
              </ul>
            )}
            {answer.allergy && <p className={styles.note}>Alergeny si pro jistotu ověř přímo v restauraci.</p>}
          </div>
        )}
      </div>
      {question.length > MAX - 60 && <p className={styles.note}>Zbývá {MAX - question.length} znaků.</p>}
    </section>
  );
}
