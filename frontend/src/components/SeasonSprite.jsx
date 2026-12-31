import { useEffect, useRef } from "react";

/** One painted piece of festival art (fx/paint.js) as a small picture. The painter loads only while a festival is on.
 *  `fluid` leaves the size to CSS (the logo hat follows the logo); otherwise `size` is its longer side in px. */
export default function SeasonSprite({ name, size, fluid = false, className, style }) {
  const ref = useRef(null);
  useEffect(() => {
    let gone = false;
    import("../fx/paint").then(({ SPRITES, paintSprite }) => {
      const c = ref.current, s = SPRITES[name];
      if (gone || !c || !s) return;
      const k = size / Math.max(s.w, s.h), px = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
      const full = document.createElement("canvas");
      full.width = s.w; full.height = s.h;
      paintSprite(full.getContext("2d"), name, 0, 0, s.w, s.h);
      c.width = Math.round(s.w * k * px); c.height = Math.round(s.h * k * px);
      if (!fluid) { c.style.width = `${s.w * k}px`; c.style.height = `${s.h * k}px`; }
      const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.drawImage(full, 0, 0, c.width, c.height);
    }).catch(() => { /* decoration only */ });
    return () => { gone = true; };
  }, [name, size, fluid]);
  return <canvas ref={ref} width={1} height={1} className={className} style={{ display: "block", ...style }} aria-hidden="true" />;
}
