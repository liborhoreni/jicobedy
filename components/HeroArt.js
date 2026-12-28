// Prostřený stůl v barvách JIC, jen ozdoba.
export default function HeroArt({ className }) {
  return (
    <svg className={className} viewBox="0 0 560 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="560" height="300" fill="#b6deff" />
      <path d="M0 0h60v60H0zM60 60h60v60H60zM500 240h60v60h-60zM440 180h60v60h-60z" fill="#fff" opacity=".45" />
      <circle cx="270" cy="156" r="112" fill="#fff" />
      <circle cx="270" cy="156" r="80" fill="none" stroke="#e1dce6" strokeWidth="3" />
      <path d="M204 150a66 66 0 0 1 84-57l-18 63z" fill="#fed875" />
      <path d="M296 98a64 64 0 0 1 38 62l-58-2z" fill="#6fae85" />
      <path d="M208 170q60-14 124 4a64 64 0 0 1-124-4z" fill="#d9683c" />
      <g fill="#fff" opacity=".85"><path d="M236 184h10v10h-10zM264 196h10v10h-10zM292 184h10v10h-10zM264 176h10v10h-10z" /></g>
      <g fill="#640aba">
        <path d="M106 62h7v54h-7zM121 62h7v54h-7zM136 62h7v54h-7zM106 110h37v14h-37zM120 124h9v126h-9z" />
        <path d="M404 62h10v188h-10zM414 62q16 18 14 92h-14z" />
      </g>
      <circle cx="492" cy="82" r="50" fill="#fff" />
      <circle cx="492" cy="82" r="37" fill="#fed875" />
      <path d="M474 72h10v10h-10zM496 88h10v10h-10zM500 62h8v8h-8z" fill="#6fae85" />
    </svg>
  );
}
