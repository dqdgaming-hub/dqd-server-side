/* Festive touch on the DQD logo while a festival is on: a Santa hat at Christmas, a party hat for New Year and the
 * annual function, a witch hat at Halloween; every other festival shows its emblem on the corner of the mark.
 * Gone when the visitor switches festive effects off. The art is painted in fx/paint.js. */
import { SEASON_LOOK } from "../lib/season";
import { useSeason } from "./Season";
import SeasonSprite from "./SeasonSprite";

export default function SeasonLogo({ size }) {
  const { season, mode } = useSeason();
  if (mode === "off") return null;
  const { hat, emblem } = SEASON_LOOK[season.key];
  return (
    <span className={hat ? `logo-hat logo-hat-${season.key}` : "logo-badge"} aria-hidden="true">
      <SeasonSprite name={hat || emblem} size={Math.max(24, Math.round(size * 0.8))} fluid />
    </span>
  );
}
