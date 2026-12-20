import { ArrowRight, CalendarDays, CircleHelp, Clapperboard, Clock, Gamepad2, MapPin, Navigation, Package, Percent, Trophy, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { BOOKING_MAX_PLAYERS, CONTACT, HOURS, LIMITS } from "../lib/constants";
import { useSite } from "../lib/context";
import { openHours } from "../lib/format";
import { Reveal } from "./ui";

/** Where we are and when we're open: plain facts for visitors (and the people searching for a gaming lounge nearby). */
export function VisitInfo({ title = "A gaming lounge in Kadavanthra, Kochi", intro, compact = false, spaced = false, headingId = "visit-title" }) {
  const { site } = useSite() || {};
  const facts = [
    [MapPin, "Address", site?.address || CONTACT.address],
    [Clock, "Hours", `Open every day, ${openHours(site, HOURS)}. Walk-ins are welcome when a screen is free.`],
    [Users, "Groups", `Up to ${site?.max_group || BOOKING_MAX_PLAYERS} people per booking: friends, birthdays, college groups and office teams.`],
    [CalendarDays, "Booking", `Book online up to ${site?.max_days_ahead || LIMITS.maxDaysAhead} days ahead, or message us on WhatsApp.`],
  ];
  return (
    <section className={`visit${compact ? " compact" : ""}${spaced ? " spaced" : ""}`} aria-labelledby={headingId}>
      <Reveal>
        <h2 id={headingId} className="visit-title">{title}</h2>
        <p className="text-2 visit-intro">
          {intro || "DQD Gaming Hub is a gaming lounge and café in Ernakulam, a few steps from Kadavanthra Junction. Play PS5, VR and racing sims, join a tournament, or book the private screening room for your group."}
        </p>
      </Reveal>
      <ul className="visit-facts">
        {facts.map(([I, h, t], i) => (
          <Reveal as="li" key={h} i={i} className="card visit-fact">
            <span className="avatar" aria-hidden="true"><I size={18} /></span>
            <span><b>{h}</b><span className="text-2">{t}</span></span>
          </Reveal>
        ))}
      </ul>
      <div className="row wrap visit-cta">
        <a className="btn primary" href={CONTACT.mapsUrl} target="_blank" rel="noopener noreferrer"><Navigation size={16} /> Get directions</a>
        <Link to="/faq" className="btn"><CircleHelp size={16} /> Read the FAQ</Link>
      </div>
    </section>
  );
}

const EXPLORE = [
  { to: "/games", icon: Gamepad2, label: "Games", text: "PS5, VR, racing sims and more" },
  { to: "/events", icon: Trophy, label: "Events & tournaments", text: "Compete for prizes" },
  { to: "/combos", icon: Package, label: "Combo packs", text: "For groups and birthdays" },
  { to: "/spaces", icon: Clapperboard, label: "Private screening space", text: "Your room, your show" },
  { to: "/happy-hours", icon: Percent, label: "Happy hours", text: "Cheaper slots, no code" },
  { to: "/faq", icon: CircleHelp, label: "FAQ", text: "Prices, hours, age, booking" },
  { to: "/contact", icon: MapPin, label: "Directions", text: "Kadavanthra Junction, Kochi" },
];

/** Links to related pages at the foot of a page. `extra` links go first; the current page is left out. */
export function ExploreLinks({ exclude, extra = [], title = "Plan your visit", max = 6 }) {
  const links = [...extra, ...EXPLORE.filter((l) => !extra.some((x) => x.to === l.to))].filter((l) => l.to !== exclude).slice(0, max);
  return (
    <nav className="explore" aria-label={title}>
      <h2 className="explore-title">{title}</h2>
      <ul className="explore-grid">
        {links.map(({ to, icon: I = Gamepad2, label, text }) => (
          <li key={to}>
            <Link to={to} className="card explore-card">
              <span className="avatar" aria-hidden="true"><I size={18} /></span>
              <span className="explore-text"><b>{label}</b><small className="muted">{text}</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
