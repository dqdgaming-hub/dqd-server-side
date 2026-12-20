/**
 * Ready-made designs. Each builder lays itself out for any page size (W × H) and takes its colours from palette P
 * (the DQD design tokens, read at runtime), so templates follow the system theme and never hard-code colours.
 * Every coloured layer names its palette role so "Apply theme" can recolour it later.
 */
import { linear, makeLayer, radial, solid } from "./scene.js";

const unit = (W, H) => Math.min(W, H * 0.8) / 100;

function text(W, H, P, s, extra) {
  return makeLayer("text", W, H, P, { fontFamily: "Inter", fontWeight: 600, fontSize: Math.round(4 * s), lineHeight: 1.3, ...extra });
}

function frame(W, H, P, s, bg) {
  return { version: 1, background: { ...bg, image: null }, layers: [] };
}

const TEMPLATES = [
  {
    key: "tournament",
    label: "Tournament invite",
    hint: "Prize pool, date and a QR to register",
    build(W, H, P) {
      const s = unit(W, H);
      const m = Math.round(7 * s);
      const sc = frame(W, H, P, s, { paint: linear(P.bg2, P.bg, 100), roles: ["bg2", "bg"] });
      const cw = W - 2 * m;
      sc.layers.push(
        makeLayer("circle", W, H, P, { name: "Glow", x: Math.round(W * 0.85), y: Math.round(H * 0.18), radiusX: Math.round(45 * s), radiusY: Math.round(45 * s),
          fill: radial(P.primary, P.bg2), fillRole: null, fillStops: ["primary", "bg2"], opacity: 0.45 }),
        makeLayer("logo", W, H, P, { x: m, y: m, height: Math.round(14 * s), width: Math.round(14 * s * 1.08) }),
        text(W, H, P, s, { name: "Eyebrow", x: m, y: Math.round(H * 0.24), width: cw, align: "left", text: "YOU'RE INVITED TO THE", fontSize: Math.round(4.2 * s),
          fontWeight: 700, letterSpacing: Math.round(0.6 * s), fill: P.primaryInk, fillRole: "primaryInk" }),
        text(W, H, P, s, { name: "Title", x: m, y: Math.round(H * 0.24 + 7 * s), width: cw, align: "left", text: "WEEKEND\nFIFA CUP", fontFamily: "Barlow Condensed",
          fontWeight: 800, fontSize: Math.round(22 * s), lineHeight: 0.9, fill: P.text, fillRole: "text",
          shadow: { enabled: true, color: P.bg, blur: Math.round(3 * s), offsetX: 0, offsetY: Math.round(1 * s), opacity: 0.5 } }),
        makeLayer("rect", W, H, P, { name: "Accent bar", x: m, y: Math.round(H * 0.24 + 50 * s), width: Math.round(18 * s), height: Math.round(1.6 * s), cornerRadius: Math.round(s) }),
        text(W, H, P, s, { name: "Details", x: m, y: Math.round(H * 0.24 + 56 * s), width: Math.round(cw - 30 * s), align: "left", text: "Sunday 28 Dec · 4 PM\nDQD Gaming Hub, Kadavanthra",
          fontSize: Math.round(5 * s), fill: P.text, fillRole: "text" }),
        makeLayer("rect", W, H, P, { name: "Prize pill", x: m, y: Math.round(H * 0.24 + 75 * s), width: Math.round(52 * s), height: Math.round(11 * s), cornerRadius: Math.round(5.5 * s) }),
        text(W, H, P, s, { name: "Prize", x: m, y: Math.round(H * 0.24 + 77.6 * s), width: Math.round(52 * s), text: "₹5,000 PRIZE POOL", fontFamily: "Barlow Condensed",
          fontWeight: 800, fontSize: Math.round(6 * s), letterSpacing: Math.round(0.3 * s), lineHeight: 1, fill: P.onPrimary, fillRole: "onPrimary" }),
        makeLayer("qr", W, H, P, { x: Math.round(W - m - 24 * s), y: Math.round(H - m - 30 * s), size: Math.round(24 * s) }),
        text(W, H, P, s, { name: "QR label", x: Math.round(W - m - 24 * s), y: Math.round(H - m - 4.5 * s), width: Math.round(24 * s), text: "Scan to register",
          fontSize: Math.round(3 * s), fill: P.muted, fillRole: "muted" }),
      );
      return sc;
    },
  },
  {
    key: "birthday",
    label: "Birthday party",
    hint: "Confetti, the birthday name and an RSVP QR",
    build(W, H, P) {
      const s = unit(W, H);
      const sc = frame(W, H, P, s, { paint: radial(P.bg2, P.bg), roles: ["bg2", "bg"] });
      const confetti = [
        ["star", 0.12, 0.14, "warn"], ["circle", 0.86, 0.12, "danger"], ["star", 0.9, 0.42, "primary"], ["circle", 0.08, 0.5, "success"],
        ["star", 0.16, 0.82, "danger"], ["circle", 0.82, 0.8, "warn"], ["circle", 0.5, 0.07, "primary"],
      ];
      confetti.forEach(([type, fx, fy, role], i) => {
        const r = Math.round((i % 2 ? 4 : 6) * s);
        sc.layers.push(type === "star"
          ? makeLayer("star", W, H, P, { name: "Confetti", x: Math.round(W * fx), y: Math.round(H * fy), innerRadius: Math.round(r * 0.5), outerRadius: r, rotation: i * 17,
            fill: solid(P[role]), fillRole: role })
          : makeLayer("circle", W, H, P, { name: "Confetti", x: Math.round(W * fx), y: Math.round(H * fy), radiusX: Math.round(r * 0.7), radiusY: Math.round(r * 0.7),
            fill: solid(P[role]), fillRole: role }));
      });
      const cw = Math.round(W * 0.84);
      const x = Math.round((W - cw) / 2);
      sc.layers.push(
        text(W, H, P, s, { name: "Eyebrow", x, y: Math.round(H * 0.2), width: cw, text: "JOIN US FOR", fontWeight: 700, fontSize: Math.round(4.5 * s),
          letterSpacing: Math.round(0.8 * s), fill: P.warn, fillRole: "warn" }),
        text(W, H, P, s, { name: "Title", x, y: Math.round(H * 0.2 + 7 * s), width: cw, text: "AARAV'S\n10TH BIRTHDAY", fontFamily: "Barlow Condensed", fontWeight: 800,
          fontSize: Math.round(17 * s), lineHeight: 0.95, fill: P.text, fillRole: "text" }),
        text(W, H, P, s, { name: "Subtitle", x, y: Math.round(H * 0.2 + 42 * s), width: cw, text: "Gaming party · cake · prizes", fontSize: Math.round(5 * s),
          fill: P.primaryInk, fillRole: "primaryInk" }),
        makeLayer("line", W, H, P, { name: "Divider", x: Math.round(W / 2 - 15 * s), y: Math.round(H * 0.2 + 53 * s), points: [0, 0, Math.round(30 * s), 0],
          strokeWidth: Math.max(2, Math.round(0.6 * s)), strokeColor: P.muted, strokeRole: "muted" }),
        text(W, H, P, s, { name: "Details", x, y: Math.round(H * 0.2 + 58 * s), width: cw, text: "Saturday 3 Jan · 5–8 PM\nDQD Gaming Hub, Kadavanthra", fontSize: Math.round(4.6 * s),
          fill: P.text, fillRole: "text" }),
        makeLayer("qr", W, H, P, { x: Math.round(W / 2 - 11 * s), y: Math.round(H - 34 * s), size: Math.round(22 * s) }),
        text(W, H, P, s, { name: "QR label", x, y: Math.round(H - 10 * s), width: cw, text: "Scan to RSVP", fontSize: Math.round(3.2 * s), fill: P.muted, fillRole: "muted" }),
      );
      return sc;
    },
  },
  {
    key: "event",
    label: "Event poster",
    hint: "Big headline, date block and a booking button",
    build(W, H, P) {
      const s = unit(W, H);
      const m = Math.round(7 * s);
      const sc = frame(W, H, P, s, { paint: linear(P.bg, P.bg2, 60), roles: ["bg", "bg2"] });
      const cw = W - 2 * m;
      sc.layers.push(
        makeLayer("circle", W, H, P, { name: "Orb", x: Math.round(W * 0.5), y: Math.round(H * 0.3), radiusX: Math.round(38 * s), radiusY: Math.round(38 * s),
          fill: linear(P.primary, P.bg2, 120), fillRole: null, fillStops: ["primary", "bg2"] }),
        makeLayer("star", W, H, P, { name: "Spark", x: Math.round(W * 0.5 + 30 * s), y: Math.round(H * 0.3 - 28 * s), numPoints: 4, innerRadius: Math.round(1.6 * s),
          outerRadius: Math.round(7 * s), fill: solid(P.text), fillRole: "text" }),
        makeLayer("logo", W, H, P, { x: Math.round(W / 2 - 6.5 * s), y: m, height: Math.round(12 * s), width: Math.round(13 * s) }),
        text(W, H, P, s, { name: "Title", x: m, y: Math.round(H * 0.3 + 26 * s), width: cw, text: "VR NIGHT", fontFamily: "Barlow Condensed", fontWeight: 900,
          fontSize: Math.round(26 * s), lineHeight: 0.9, letterSpacing: Math.round(0.5 * s), fill: P.text, fillRole: "text" }),
        text(W, H, P, s, { name: "Subtitle", x: m, y: Math.round(H * 0.3 + 50 * s), width: cw, text: "Four headsets. Ten worlds. One night only.", fontSize: Math.round(4.6 * s),
          fill: P.muted, fillRole: "muted" }),
        makeLayer("rect", W, H, P, { name: "Date block", x: m, y: Math.round(H - m - 22 * s), width: Math.round(cw * 0.55), height: Math.round(16 * s), cornerRadius: Math.round(3 * s),
          fill: solid(P.surface), fillRole: "surface" }),
        text(W, H, P, s, { name: "Date", x: Math.round(m + 4 * s), y: Math.round(H - m - 19 * s), width: Math.round(cw * 0.55 - 8 * s), align: "left",
          text: "FRI 9 JAN · 7 PM\nTickets ₹499", fontSize: Math.round(4.4 * s), fontWeight: 700, fill: P.text, fillRole: "text" }),
        makeLayer("qr", W, H, P, { x: Math.round(W - m - 18 * s), y: Math.round(H - m - 22 * s), size: Math.round(18 * s) }),
      );
      return sc;
    },
  },
  {
    key: "offer",
    label: "Offer flyer",
    hint: "A big discount badge with the terms below",
    build(W, H, P) {
      const s = unit(W, H);
      const m = Math.round(7 * s);
      const sc = frame(W, H, P, s, { paint: solid(P.bg), roles: ["bg"] });
      const cw = W - 2 * m;
      sc.layers.push(
        makeLayer("rect", W, H, P, { name: "Band", x: 0, y: Math.round(H * 0.62), width: W, height: Math.round(H * 0.38), cornerRadius: 0, fill: solid(P.bg2), fillRole: "bg2" }),
        text(W, H, P, s, { name: "Eyebrow", x: m, y: Math.round(H * 0.08), width: cw, text: "HAPPY HOURS", fontFamily: "Barlow Condensed", fontWeight: 800,
          fontSize: Math.round(9 * s), letterSpacing: Math.round(0.8 * s), fill: P.primaryInk, fillRole: "primaryInk" }),
        makeLayer("star", W, H, P, { name: "Burst", x: Math.round(W / 2), y: Math.round(H * 0.36), numPoints: 16, innerRadius: Math.round(26 * s), outerRadius: Math.round(32 * s),
          fill: solid(P.warn), fillRole: "warn" }),
        text(W, H, P, s, { name: "Discount", x: Math.round(W / 2 - 30 * s), y: Math.round(H * 0.36 - 12 * s), width: Math.round(60 * s), text: "30%\nOFF",
          fontFamily: "Barlow Condensed", fontWeight: 900, fontSize: Math.round(13 * s), lineHeight: 0.85, fill: P.bg, fillRole: "bg" }),
        text(W, H, P, s, { name: "When", x: m, y: Math.round(H * 0.66), width: cw, text: "Mon–Thu · 11 AM to 4 PM", fontFamily: "Barlow Condensed", fontWeight: 700,
          fontSize: Math.round(8 * s), fill: P.text, fillRole: "text" }),
        text(W, H, P, s, { name: "Terms", x: m, y: Math.round(H * 0.66 + 11 * s), width: cw, text: "On all PS5 and racing-sim sessions. Show this poster at the counter.",
          fontSize: Math.round(3.6 * s), fontWeight: 500, fill: P.muted, fillRole: "muted" }),
        makeLayer("logo", W, H, P, { x: m, y: Math.round(H - m - 12 * s), height: Math.round(12 * s), width: Math.round(13 * s) }),
        makeLayer("qr", W, H, P, { x: Math.round(W - m - 18 * s), y: Math.round(H - m - 18 * s), size: Math.round(18 * s) }),
      );
      return sc;
    },
  },
];

export default TEMPLATES;
