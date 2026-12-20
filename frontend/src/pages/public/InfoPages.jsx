import { motion } from "framer-motion";
import { AlertTriangle, ChevronDown, Clock, Gamepad2, Heart, Mail, MapPin, MessageCircle, Phone, ShieldCheck, Sparkles, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import Arcade from "../../arcade/LazyArcade";
import { Reveal, SectionHead } from "../../components/ui";
import { BRAND, CONTACT, FAQ, HOURS } from "../../lib/constants";
import { useSite } from "../../lib/context";
import { openHours } from "../../lib/format";
import { businessLd, useSeo } from "../../lib/seo";

const UPDATED = "22 November 2026";

function Doc({ title, intro, sections, seo, updated = UPDATED, draft = false }) {
  useSeo(seo);
  return (
    <section className="container" style={{ paddingTop: 30, maxWidth: 880 }}>
      <Reveal>
        <div className="eyebrow">Legal & policies</div>
        <h1 style={{ fontSize: "var(--fs-h1)", marginTop: 12 }}>{title}</h1>
        <p className="muted" style={{ marginTop: 8 }}>Last updated {updated}</p>
        {draft && (
          <div className="card row" role="note" style={{ marginTop: 16, padding: "12px 16px", gap: 10, alignItems: "flex-start", background: "var(--warn-soft)", borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)" }}>
            <AlertTriangle size={18} style={{ color: "var(--warn)", flex: "none", marginTop: 2 }} aria-hidden="true" />
            <p className="text-2" style={{ margin: 0 }}><b>Draft, pending legal review.</b> This page describes what the site actually does today, but it hasn't been checked by a lawyer yet and may change.</p>
          </div>
        )}
        {intro && <p className="text-2" style={{ marginTop: 18, fontSize: 16.5 }}>{intro}</p>}
      </Reveal>
      <div className="stack" style={{ gap: 14, marginTop: 28 }}>
        {sections.map(([h, body], i) => (
          <Reveal key={h} i={i % 4} className="card" style={{ padding: 22 }}>
            <h2 style={{ fontSize: 20, marginBottom: 10 }}>{i + 1}. {h}</h2>
            {(Array.isArray(body) ? body : [body]).map((p, j) => (
              Array.isArray(p) ? (
                <ul key={j} style={{ margin: "6px 0 0", paddingLeft: 20, color: "var(--text-2)", display: "grid", gap: 6 }}>{p.map((li) => <li key={li}>{li}</li>)}</ul>
              ) : <p key={j} className="text-2" style={{ marginTop: j ? 10 : 0 }}>{p}</p>
            ))}
          </Reveal>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 26 }}>Questions? <Link to="/contact" style={{ color: "var(--ice)" }}>Contact us</Link> — we're happy to help.</p>
    </section>
  );
}

export function RulesPage() {
  return (
    <Doc title="House rules" seo={{ title: "House Rules", description: "DQD Gaming Hub house rules — fair play, safety, zero tolerance for illegal activity." }}
      intro="DQD is a friendly space for everyone. These rules keep it safe, legal and fun. By entering or booking, you agree to follow them; staff may refuse service or ask anyone breaking them to leave without refund."
      sections={[
        ["Zero tolerance for illegal activity", [
          "The following are strictly prohibited on the premises and will be reported to the police where required:",
          ["Possession, sale or use of drugs, narcotics or any controlled substance", "Alcohol, smoking and vaping anywhere inside the venue", "Gambling, betting or wagering of money on any game or tournament", "Weapons, sharp objects, fireworks or anything dangerous", "Piracy — copying, downloading or sharing pirated games, films or software", "Hacking, cheating tools, account theft or tampering with our systems", "Harassment, threats, hate speech, or violence of any kind", "Recording or photographing other guests without their consent"],
        ]],
        ["Respect people", ["Be kind to other players and our staff. Trash talk stays friendly and in-game. Any discrimination based on gender, religion, caste, race, orientation or disability is not tolerated."]],
        ["Respect the equipment", ["Controllers, headsets, wheels and screens are shared — handle them gently. Damage caused by misuse or negligence will be charged at repair or replacement cost.", "Don't unplug, open or move equipment. Ask staff for help with any setup."]],
        ["Age & content ratings", ["Children under 13 must be accompanied by an adult. Games and films are offered according to their PEGI/ESRB/CBFC ratings — staff may decline age-inappropriate titles.", "VR and motion simulators are not recommended for children under 12, pregnant guests, or people with heart conditions, epilepsy or motion sickness."]],
        ["Private mini theatre", ["The streaming space is for private, personal viewing only. Public performance, ticketed screenings, recording or rebroadcasting content is prohibited.", "Use your own legitimate streaming subscriptions. Log out of your accounts when you leave — we are not responsible for saved sessions.", "Keep the door policy: only your booked group, up to the stated seat count."]],
        ["Food, cleanliness & safety", ["Outside food and drinks aren't allowed. Keep drinks away from consoles and keyboards. Follow staff instructions during any emergency and keep exits clear."]],
        ["Time slots", ["Sessions start and end at the booked time. Late arrival does not extend the slot when the next group is waiting. Extensions depend on availability."]],
        ["CCTV", ["Public areas (not restrooms or the inside of the private theatre during sessions) are monitored by CCTV for safety. Footage is kept for a limited period and shared only with authorities when legally required."]],
      ]} />
  );
}

export function TermsPage() {
  return (
    <Doc title="Terms & conditions" draft seo={{ title: "Terms & Conditions", description: "Terms and conditions for booking and using DQD Gaming Hub services." }}
      intro={`These terms apply to everyone who visits ${BRAND.name}, uses this website, or books a session, event, combo pack or the private theatre.`}
      sections={[
        ["Bookings", ["Online bookings are requests until approved by our team. You'll receive a confirmation email with a PDF e-ticket once approved. Please call us after booking to confirm your slot.", "WhatsApp (“book without sign in”) requests are confirmed only after our team replies."]],
        ["Payment", ["Payment is collected at the venue in Indian Rupees. Prices shown include applicable discounts such as happy hours. We may update prices at any time; the price shown when you booked is honoured."]],
        ["Accounts", ["You are responsible for keeping your password safe and for activity on your account. Provide accurate details. We may suspend accounts that break these terms or the house rules."]],
        ["Loyalty points", ["Points are earned when a session is checked in or completed, have no cash value, are non-transferable and may be adjusted for misuse or reversed bookings. The programme may change with notice."]],
        ["Events & tournaments", ["Event formats, schedules and prizes may change due to unforeseen circumstances. Organiser decisions on match results are final. No entry fee is a wager; prizes are rewards for skill-based competition."]],
        ["Conduct & liability", ["You must follow the house rules. Use VR and simulators at your own risk after reading safety guidance. To the extent permitted by law, our liability is limited to the amount paid for the affected booking. We're not responsible for personal belongings left unattended."]],
        ["Intellectual property", ["The DQD name, logo and website content belong to DQD Gaming Hub. Game titles and trademarks belong to their respective owners."]],
        ["Governing law", ["These terms are governed by the laws of India. Courts in Ernakulam, Kerala have jurisdiction."]],
      ]} />
  );
}

export function PrivacyPage() {
  return (
    <Doc title="Privacy policy" draft updated="20 December 2026"
      seo={{ title: "Privacy Policy", description: "What DQD Gaming Hub collects when you browse, sign up, sign in with Google, book or use loyalty points, and why." }}
      intro={`This explains, in plain English, what ${BRAND.name} collects when you use this website and why. We never sell your data.`}
      sections={[
        ["When you browse (no account needed)", [[
          "A random visitor ID saved in your browser (only if you accept on the cookie banner), so we can count visits and link a visitor's actions together.",
          "The pages you open, the site you came from, your screen size, language and time zone (again, only after you accept).",
          "How often each page, game and event is opened, as daily totals with no link to you (only after you accept). Opening the same game or event again within 30 minutes counts once.",
          "Your IP address, device type, browser and operating system. These are recorded with every request for security, abuse prevention and fixing errors, whatever you choose on the banner.",
          "Crash reports when this website or our server hits an error: the error message, a technical trace, the page, the time, your browser type and, if you're signed in, which account. Never what you typed, passwords, codes or payment details.",
        ]]],
        ["When you create an account", [[
          "First and last name, email, mobile number, gender and date of birth.",
          "Your password, stored only as a secure hash. We can't read it.",
          "An optional profile photo, stored encrypted.",
          "A one-time code sent to your email to confirm it's you.",
        ], "Your date of birth is used for your birthday treat and birthday wishes."]],
        ["When you sign in with Google", ["If you choose Google sign-in, Google shares your name, email address and whether that email is verified. We don't receive your Google password or contacts. Google's own privacy policy applies to your Google account.",
          "On the “Book on WhatsApp” form, if Google sign-in is set up, Google may show its own one-tap prompt. If you previously chose to share your Google account with this site, Google may sign you in automatically and show a “Signing you in” notice. Either way, we receive only your name and email address. We use them to fill the form and keep the email with your request, marked as coming from Google. You can close the prompt, clear the email field, or type a different one. You can stop automatic sign-in in your Google account settings.",
          "The email field also works with your browser's own autofill, which you control. We don't use hidden fields, read saved passwords, or try to identify you from your device."]],
        ["When you book", [[
          "What you booked (game, event, combo or space), date, time, number of players and optional player names.",
          "Your mobile and email, so we can confirm the booking and send your e-ticket.",
          "A QR code on your e-ticket. It holds a signed booking reference (no personal details), which staff scan to check you in.",
          "A private ticket link that we may send you on WhatsApp.",
          "“Book on WhatsApp”: your name (optional), mobile, optional email, the slot you chose and the device details listed above. If you're signed in, we link the request to your account. Staff use it to reply on WhatsApp, may add notes and a status, and turn it into a booking once you agree. The chat itself happens in WhatsApp, under WhatsApp's own privacy policy.",
        ]]],
        ["Loyalty points", ["We keep your points balance and history: points earned on completed bookings, points used on bookings, bonus or birthday points from staff, and any reversals. Staff may send you a WhatsApp message when your points change. Points have no cash value, and there is no stored money or payment card on this site."]],
        ["Sign-ins and activity logs", ["For your security we record sign-ins (device, IP address, time) and keep a log of actions on the site, such as bookings, profile changes, failed sign-ins and errors. Staff with permission can see these logs. Every staff action is logged too."]],
        ["Cookies and browser storage", [[
          "Sign-in tokens: needed to keep you signed in (essential).",
          "Theme choice (dark or light) and your cookie choice: essential.",
          "Visitor ID: only after you accept.",
          "Arcade: your high scores, wins and sound on/off stay in your browser. The games run on your device and send nothing to us.",
          "Parannu Adikkada! (the arcade game for up to 6 phones): only when you host or join a game, your browser contacts PeerJS, a free outside matchmaking service, which sees the 4-letter game code and your IP address so the phones can find each other. A Google server may help the phones find a direct route. During a match your phone sends its moves to the host's phone (directly, or through PeerJS's relay when a direct link isn't possible), and the host's phone passes them on to the other players, so phones in the game can see each other's IP address. Players are shown only by colour. Nothing goes to DQD, and practice against the CPU uses no network.",
          "Analytics: none is installed today. If we add analytics, it will load only after you accept.",
          "Google services: the map on the Contact and Reviews pages, the Google sign-in button and Google's one-tap sign-in prompt load from Google, which may set its own cookies.",
        ], "You can change your choice anytime with “Cookie settings” in the footer."]],
        ["How we use it", ["To run bookings and tickets, award points, send service emails and notifications, celebrate birthdays, keep the venue and site safe, and improve the site. Staff may also send occasional offers and announcements to players. Ask us and we'll stop.",
          "Staff with access to customers can download a contact list (a spreadsheet file) with the details of registered players, and the name, mobile and email of people who booked or asked to book without an account. It's used only to contact customers about their bookings and DQD news. The download is recorded in our activity log."]],
        ["Who we share it with", ["Only providers that help us run the service: email delivery (Resend), website hosting (Netlify) and our server host. Plus Google and WhatsApp when you choose to use them, PeerJS when you host or join an online arcade game, or authorities when the law requires it. We don't sell or rent your data."]],
        ["How long we keep it", [[
          "Account and booking records: while your account is active, and as long as accounting rules require.",
          "Page-view logs: 90 days. Email delivery logs: 90 days.",
          "Daily view totals for pages, games and events (no personal details): about 13 months.",
          "Crash reports: only the latest 500 are kept; fixed ones are deleted after 90 days.",
          "Anonymous visitor records: up to 1 year after the last visit.",
          "Sign-in codes: deleted a day after they expire.",
        ]]],
        ["Security", ["Passwords are hashed, uploaded images and backups are encrypted, the site uses HTTPS, and staff only see the sections their role allows."]],
        ["Your rights", [`You can view and update your profile anytime. To get a copy of your data or have it deleted, email ${CONTACT.email}. We may keep some records where the law requires it.`]],
        ["Children", ["Accounts are for people aged 13 and over. A parent or guardian can add younger players as player names on a booking."]],
      ]} />
  );
}

export function CancellationPage() {
  return (
    <Doc title="Cancellation & refunds" seo={{ title: "Cancellation & Refund Policy", description: "Cancellation, rescheduling and refund policy for DQD Gaming Hub bookings." }}
      sections={[
        ["Cancelling a booking", ["Cancel from your dashboard any time before the session starts, or call us. Because payment is taken at the venue, there's nothing to refund for unpaid bookings."]],
        ["Rescheduling", ["Call or WhatsApp us at least 2 hours before your slot and we'll move it to any available time at no charge."]],
        ["Prepaid events & combos", ["If you paid in advance for an event or combo: cancellations 24+ hours before start get a full refund or credit; within 24 hours, a 50% credit; no-shows are not refunded."]],
        ["If we cancel", ["If we must cancel because of a technical fault or event change, you get a full refund or a free rebooking — your choice."]],
        ["Late arrival", ["Sessions end at the booked time. If you're late, the remaining time is still yours; unused time isn't refunded."]],
      ]} />
  );
}

export function AboutPage() {
  const { site } = useSite() || {};
  useSeo({ title: "About Us", keywords: ["about DQD Gaming Hub", "gaming lounge Kadavanthra"], description: `${BRAND.name} is a friendly gaming lounge in ${BRAND.city} — PS5, VR, sims, board games and a private theatre.`, jsonLd: businessLd(site) });
  const values = [
    [Heart, "Friendly first", "No gatekeeping. First-timers and pros get the same warm welcome."],
    [ShieldCheck, "Safe & clean", "Sanitised gear after every session, CCTV, clear house rules."],
    [Sparkles, "Always fresh", "New titles, weekly events and seasonal surprises."],
    [Users, "Built for groups", "Birthdays, dates, office teams, college squads — we've got the setup."],
  ];
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <div className="about-grid">
        <Reveal>
          <div className="eyebrow">About us</div>
          <h1 style={{ fontSize: "var(--fs-h1)", marginTop: 12 }}>A living room for<br /><span className="gradient-text">every kind of player.</span></h1>
          <p className="text-2" style={{ marginTop: 18, fontSize: 17 }}>{BRAND.name} started with a simple idea: gaming is better together. We built a calm, comfortable lounge in {BRAND.city} where friends, families and teams can play the latest titles on great screens without owning a single console.</p>
          <p className="text-2" style={{ marginTop: 12, fontSize: 17 }}>Today you can race on direct-drive sims, step into VR, battle on PS5, settle scores over board games, or book our private mini theatre for a movie night that feels like your own cinema.</p>
          <div className="row wrap" style={{ gap: 10, marginTop: 22 }}><Link to="/games" className="btn primary">Explore games</Link><Link to="/contact" className="btn">Visit us</Link></div>
        </Reveal>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
          {values.map(([I, h, t], i) => (
            <Reveal key={h} i={i} className="card" style={{ padding: 20 }}>
              <span className="avatar" style={{ borderRadius: 14 }}><I size={18} /></span>
              <h3 style={{ fontSize: 17, marginTop: 12 }}>{h}</h3>
              <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>{t}</p>
            </Reveal>
          ))}
        </div>
      </div>
      <style>{`.about-grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:40px;align-items:center}@media(max-width:860px){.about-grid{grid-template-columns:1fr}}`}</style>
    </section>
  );
}

export function ContactPage() {
  const { site } = useSite() || {};
  useSeo({ title: "Contact Us", keywords: ["DQD Gaming Hub contact", "gaming cafe Kochi phone", "DQD Gaming location"], description: `Call, WhatsApp or visit ${BRAND.name} at ${CONTACT.address}.`, jsonLd: businessLd(site) });
  const phone = site?.phone || CONTACT.phone;
  const wa = site?.whatsapp || CONTACT.whatsapp;
  const cards = [
    [Phone, "Call us", phone, `tel:${phone}`],
    [MessageCircle, "WhatsApp", "Chat with the front desk", `https://wa.me/${wa}`],
    [Mail, "Email", CONTACT.email, `mailto:${CONTACT.email}`],
    [MapPin, "Visit", site?.address || CONTACT.address, CONTACT.mapsUrl],
  ];
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <SectionHead page eyebrow="Contact" title="Come say hi" sub={`Open every day, ${openHours(site, HOURS)}. Walk-ins welcome when screens are free.`} />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))" }}>
        {cards.map(([I, h, t, href], i) => (
          <Reveal key={h} i={i}>
            <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="card" style={{ padding: 20, display: "block", height: "100%" }}>
              <span className="avatar" style={{ borderRadius: 14 }}><I size={18} /></span>
              <h3 style={{ fontSize: 17, marginTop: 12 }}>{h}</h3>
              <p className="muted" style={{ fontSize: 14, marginTop: 4, wordBreak: "break-word" }}>{t}</p>
            </a>
          </Reveal>
        ))}
      </div>
      <Reveal className="card" style={{ marginTop: 18, overflow: "hidden", padding: 0 }}>
        <iframe title="Map to DQD Gaming Hub" src={CONTACT.mapsEmbed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" style={{ width: "100%", height: 360, border: 0, display: "block", filter: "saturate(.9)" }} />
      </Reveal>
      <p className="hint row" style={{ marginTop: 12 }}><Clock size={13} /> Best time to call: 11 AM – 9 PM</p>
    </section>
  );
}

export function FaqPage() {
  const [open, setOpen] = useState(0);
  useSeo({
    title: "FAQ", description: "Answers to common questions about booking, payment, age limits and the private theatre at DQD Gaming Hub.",
    jsonLd: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  });
  return (
    <section className="container" style={{ paddingTop: 30, maxWidth: 820 }}>
      <SectionHead page eyebrow="Help" title="Frequently asked questions" />
      <div className="stack" style={{ gap: 10 }}>
        {FAQ.map(([q, a], i) => (
          <div key={q} className="card" style={{ padding: 0, overflow: "hidden" }}>
            <button onClick={() => setOpen(open === i ? -1 : i)} className="row between" style={{ width: "100%", padding: "18px 20px", background: "none", border: 0, cursor: "pointer", textAlign: "left", fontWeight: 700, fontSize: 16 }} aria-expanded={open === i}>
              {q}
              <motion.span animate={{ rotate: open === i ? 180 : 0 }}><ChevronDown size={18} /></motion.span>
            </button>
            <motion.div initial={false} animate={{ height: open === i ? "auto" : 0, opacity: open === i ? 1 : 0 }} style={{ overflow: "hidden" }}>
              <p className="text-2" style={{ padding: "0 20px 18px" }}>{a}</p>
            </motion.div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ArcadePage() {
  useSeo({ title: "Free Arcade", description: "13 free browser games from DQD Gaming Hub, like Vallam Vibe and Chaya Man. Parannu Adikkada! is a jet dogfight for up to 6 phones.", keywords: ["free online games", "browser arcade", "snake boat race game", "kerala games online"] });
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <SectionHead page eyebrow={<><Gamepad2 size={13} style={{ verticalAlign: -2 }} /> DQD Arcade</>} title="Warm up your thumbs" sub="Free, instant, no sign-in. High scores are saved on this device. Parannu Adikkada! is a jet dogfight for up to 6 phones: friends join with a code." />
      <Arcade />
    </section>
  );
}
