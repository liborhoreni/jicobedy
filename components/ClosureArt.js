// Obrázky k podnikům, které dnes nevaří.
function Holiday() {
  return (
    <svg viewBox="0 0 160 110" role="img" aria-label="Dovolená">
      <defs><clipPath id="dovolena"><rect width="160" height="110" rx="10" /></clipPath></defs>
      <g clipPath="url(#dovolena)">
        <rect width="160" height="110" fill="#fde9c8" />
        <circle cx="42" cy="36" r="17" fill="#f59e0b" />
        <rect y="58" width="160" height="26" fill="#38a3c5" />
        <path d="M0 66q10-5 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0" fill="none" stroke="#fff" strokeWidth="2" opacity=".6" />
        <path d="M0 110V90q40-14 80-10t80-6v36z" fill="#f3d19c" />
        <path d="M118 92q3-30-5-52" fill="none" stroke="#92623a" strokeWidth="6" strokeLinecap="round" />
        <g fill="#2f9e5b">
          <path d="M113 40q-16-15-34-3 19-3 34 3z" /><path d="M113 40q-6-20-26-20 17 6 26 20z" />
          <path d="M113 40q7-20 27-18-18 5-27 18z" /><path d="M113 40q18-12 33 4-18-6-33-4z" />
          <path d="M113 40q-17-1-24 16 11-12 24-16z" /><path d="M113 40q17 1 22 18-9-13-22-18z" />
        </g>
        <path d="M34 98l22-12 14 4-22 12z" fill="#e74c3c" /><path d="M34 98l-5-12" stroke="#e74c3c" strokeWidth="4" strokeLinecap="round" />
        <path d="M52 86V62" stroke="#78716c" strokeWidth="2" /><path d="M32 66q20-22 40 0z" fill="#9b59b6" /><path d="M45 66q7-20 14 0z" fill="#fff" opacity=".75" />
      </g>
    </svg>
  );
}

function Christmas() {
  return (
    <svg viewBox="0 0 160 110" role="img" aria-label="Vánoční svátky">
      <defs><clipPath id="vanoce"><rect width="160" height="110" rx="10" /></clipPath></defs>
      <g clipPath="url(#vanoce)">
        <rect width="160" height="110" fill="#27476b" />
        <path d="M0 110V90q40-14 80-6t80-4v30z" fill="#fff" />
        <rect x="74" y="80" width="12" height="14" fill="#7c4a26" />
        <path d="M80 20l20 26H60z" fill="#2f9e5b" /><path d="M80 34l26 30H54z" fill="#2a8f52" /><path d="M80 50l32 34H48z" fill="#247d47" />
        <path d="M80 9l3 7 7 .5-5.5 4.5 2 7L80 24l-6.5 4 2-7L70 16.5l7-.5z" fill="#fbbf24" />
        <g fill="#ef4444"><circle cx="72" cy="42" r="3.5" /><circle cx="92" cy="58" r="3.5" /><circle cx="64" cy="76" r="3.5" /></g>
        <g fill="#fbbf24"><circle cx="86" cy="40" r="3" /><circle cx="70" cy="60" r="3" /><circle cx="90" cy="76" r="3" /></g>
        <g fill="#fff" opacity=".85"><circle cx="20" cy="22" r="2.5" /><circle cx="38" cy="52" r="2" /><circle cx="24" cy="74" r="2.5" /><circle cx="50" cy="18" r="2" /><circle cx="118" cy="26" r="2.5" /><circle cx="138" cy="48" r="2" /><circle cx="126" cy="72" r="2.5" /><circle cx="146" cy="16" r="2" /></g>
        <rect x="114" y="78" width="22" height="18" fill="#ef4444" /><path d="M114 85h22M125 78v18" stroke="#fbbf24" strokeWidth="3" />
      </g>
    </svg>
  );
}

function Closed({ label }) {
  return (
    <svg viewBox="0 0 160 110" role="img" aria-label={label}>
      <rect width="160" height="110" rx="10" fill="#f1efec" />
      <circle cx="80" cy="14" r="4" fill="#78716c" />
      <path d="M80 14L34 42M80 14l46 28" stroke="#a8a29e" strokeWidth="2.5" />
      <g transform="rotate(-3 80 64)">
        <rect x="20" y="42" width="120" height="44" rx="6" fill="#b4442f" />
        <rect x="25" y="47" width="110" height="34" rx="3" fill="none" stroke="#fff" strokeWidth="1.5" opacity=".7" />
        <text x="80" y="71" textAnchor="middle" fill="#fff" fontSize="19" fontWeight="700" letterSpacing="1.5">{label}</text>
      </g>
    </svg>
  );
}

export default function ClosureArt({ type }) {
  if (type === 'dovolena') return <Holiday />;
  if (type === 'vanoce') return <Christmas />;
  return <Closed label={type === 'svatek' ? 'SVÁTEK' : 'ZAVŘENO'} />;
}
