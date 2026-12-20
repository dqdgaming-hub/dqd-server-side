/* Festive touch on the DQD logo while a season is live (the same season the server sends for the snow, parades and
 * greeting card). Christmas gets a Santa hat, New Year and the annual function a party hat, Halloween a witch hat;
 * every other festival shows its emblem as a small badge on the corner of the mark.
 * Hidden when the visitor switched festive effects off (profile menu) and while no season is live.
 * The colours are part of the artwork, like the rest of the season art (SeasonArt.jsx / SeasonScenes.jsx). */
import { useSite } from "../lib/context";
import { ART, Emblem, useHidden } from "./Season";

function SantaHat() {
  return (
    <svg viewBox="0 0 48 40" aria-hidden="true">
      <path d="M6 30 C10 14 22 4 34 6 C40 7 44 12 44 20 C40 15 35 14 32 16 C36 20 38 25 38 30 Z" fill="#d42f3c" />
      <path d="M32 16 C35 14 40 15 44 20 C42 18 37 17 33 19 Z" fill="#a51f2c" />
      <rect x="2" y="27" width="40" height="10" rx="5" fill="#f7f7f2" />
      <circle cx="44" cy="22" r="5" fill="#f7f7f2" />
    </svg>
  );
}

function PartyHat() {
  return (
    <svg viewBox="0 0 40 46" aria-hidden="true">
      <path d="M20 4 L35 40 L5 40 Z" fill="#2e8fd6" />
      <path d="M20 4 L24.5 14.8 L15.5 14.8 Z M13 20.8 L27 20.8 L29.6 27 L10.4 27 Z M7.8 33 L32.2 33 L35 40 L5 40 Z" fill="#f2c14e" />
      <circle cx="12" cy="36.5" r="1.6" fill="#ff5e7e" /><circle cx="27" cy="23.8" r="1.4" fill="#ff5e7e" />
      <circle cx="20" cy="4" r="4" fill="#ff5e7e" />
      <path d="M20 0 L20 -4 M16.5 1.5 L14 -1 M23.5 1.5 L26 -1" stroke="#f2c14e" strokeWidth="1.6" strokeLinecap="round" className="sa-twinkle" />
    </svg>
  );
}

function WitchHat() {
  return (
    <svg viewBox="0 0 52 42" aria-hidden="true">
      <path d="M17 32 L27 4 C29 0 33 0 34 4 C33 3 31 4 31 6 L36 32 Z" fill="#3b2756" />
      <rect x="17.5" y="25" width="18.5" height="5" fill="#ff7a1a" />
      <rect x="24.5" y="24" width="5" height="7" rx="1" fill="#f2c14e" />
      <ellipse cx="26" cy="33" rx="25" ry="6" fill="#2a1b3f" />
    </svg>
  );
}

const HATS = { christmas: SantaHat, new_year: PartyHat, annual_function: PartyHat, halloween: WitchHat };

export default function SeasonLogo({ size }) {
  const { season } = useSite() || {};
  const key = season?.key;
  const [hidden] = useHidden(key);
  if (!key || !ART[key] || hidden) return null;
  const Hat = HATS[key];
  if (Hat) {
    return <span className={`logo-hat logo-hat-${key}`} aria-hidden="true"><Hat /></span>;
  }
  return (
    <span className="logo-badge" aria-hidden="true">
      <Emblem season={key} size={Math.round(size * 0.42)} />
    </span>
  );
}
