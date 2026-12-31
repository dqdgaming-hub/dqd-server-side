/**
 * Short "how to use this page" tips shown by the i button in the dashboard header (components/PageHelp.jsx).
 * Keyed by route. Keep each tip to one plain sentence; staff tips assume no training, player tips assume a first visit.
 */

export const PAGE_HINTS = {
  /* ───────── player portal ───────── */
  "/dashboard": [
    "This is your home: upcoming sessions, your points and quick links.",
    "Tap Book a session to reserve a game, an event or a combo pack.",
    "Your QR e-ticket appears under My bookings once the team approves the booking.",
    "Every completed session earns loyalty points you can use for discounts.",
  ],
  "/dashboard/book": [
    "Pick what to play first, then the number of players, how long, the day and the time.",
    "Crossed-out times are already taken. Tap Choose another time to start at any minute.",
    "The price updates as you choose. Happy-hour and birthday discounts apply by themselves.",
    "You pay at the venue. After booking, give us a call to confirm your slot.",
  ],
  "/dashboard/bookings": [
    "All your bookings, newest first, with their status.",
    "Approved bookings have a QR e-ticket. Show it at the counter when you arrive.",
    "Need to change or cancel? Open the booking, or message us on WhatsApp.",
  ],
  "/dashboard/loyalty": [
    "You earn points for every completed session.",
    "Once you reach the minimum, tick Claim my points when booking to get money off.",
    "Points history shows what you earned and spent.",
  ],
  "/dashboard/profile": [
    "Keep your mobile number and email up to date so tickets and reminders reach you.",
    "Add your date of birth to get a birthday treat on your bookings.",
    "Change your password or photo here at any time.",
  ],

  /* ───────── admin console ───────── */
  "/admin": [
    "Today at a glance: bookings, revenue, who's online and what's coming up.",
    "Click any booking to open it and approve, check in or mark it paid.",
    "Press Ctrl K (or Jump to…) to open any section by typing its name.",
  ],
  "/admin/bookings": [
    "New booking walks you through it one step at a time: type, category, game, customer, date, time, confirm.",
    "Use the status tabs, type filter, date and search box to find a booking fast.",
    "Click a row to approve, check in, mark paid, cancel or send the ticket on WhatsApp.",
    "Leave “Approve now” on for walk-ins so the e-ticket is emailed straight away.",
  ],
  "/admin/scanner": [
    "Tap Start camera and point it at the customer's QR ticket.",
    "A green result means the ticket is valid; red explains what's wrong.",
    "No camera? Type the booking code into the box instead.",
  ],
  "/admin/live": [
    "The live floor shows every gaming station and the counter, and who is playing right now.",
    "Start a session from a station; it then shows up in the list below with its status.",
    "Changes appear on every staff screen instantly.",
  ],
  "/admin/leads": [
    "Visitors without an account book through WhatsApp; each request lands here with what they wanted and how to reach them.",
    "Create the booking once you've confirmed with them on WhatsApp, or reject the request.",
  ],
  "/admin/screens": [
    "A screen is one bookable station: a TV, sim rig, pool table or theatre.",
    "Pick which games each screen runs. Bookings are limited by free screens.",
  ],
  "/admin/games": [
    "Add each game with its default price per player per hour.",
    "Add hourly rates to make quieter hours cheaper.",
    "Hide a game to take it off the website without deleting it.",
  ],
  "/admin/events": [
    "Events show first on the home page with a countdown and seat meter.",
    "Bookings close by themselves when seats run out.",
  ],
  "/admin/combos": [
    "A combo is a fixed-price bundle: set hours for a group, plus perks.",
    "Players book combos with the same date and time steps as games.",
  ],
  "/admin/happy-hours": [
    "Happy hours discount game bookings that start inside the time window.",
    "Limit one to certain days or games. If two overlap, the bigger discount wins.",
  ],
  "/admin/menu": [
    "Everything players can order while they play.",
    "Hide an item when it's out of stock; it stays saved for later.",
  ],
  "/admin/customers": [
    "Search players by name, email or mobile.",
    "Click a row to see their bookings, points and devices.",
    "Add a customer for someone without an account; they get a temporary password.",
  ],
  "/admin/loyalty": [
    "See every player's loyalty points; use Change to add or remove points.",
    "Every change is recorded with your name in the activity log.",
  ],
  "/admin/birthdays": [
    "Upcoming birthdays of players and staff.",
    "Birthday wishes and treats are sent automatically when switched on in Settings.",
  ],
  "/admin/staff": [
    "Add staff and tick only the sections each person needs.",
    "New staff get a temporary password by email and confirm sign-in with a one-time code.",
    "Suspend someone to block sign-in without deleting their history.",
  ],
  "/admin/mail": [
    "Read and reply to the venue's email inboxes here.",
    "Pick an inbox on the left, then a conversation.",
  ],
  "/admin/notifications": [
    "Send an offer or announcement to all players, picked players or a group (e.g. booked in the last 30 days).",
    "Choose the channels, check the count, then send. Sent messages are listed with their delivery.",
  ],
  "/admin/feedback": [
    "Reviews and feedback from players after their visit.",
    "Use the New / Read / Resolved tabs to work through them, and mark each one as you handle it.",
  ],
  "/admin/finance": [
    "Revenue from bookings is added automatically.",
    "Add expenses (rent, electricity, stock) to see your real profit.",
    "Pick a date range and download the report.",
  ],
  "/admin/visitors": [
    "Who is visiting the website and from which device.",
    "Signed-in visitors show their name; others are anonymous.",
  ],
  "/admin/logs": [
    "Every important action by staff and visitors, newest first.",
    "Filter by person, category or date to find out who changed what.",
  ],
  "/admin/firewall": [
    "Block an IP address or range that is attacking the site.",
    "Repeated failed sign-ins are blocked automatically for a while.",
    "Be careful not to block your own IP (shown at the top).",
  ],
  "/admin/vitals": [
    "Server health: response times, errors and resource use.",
    "If something is red for a while, tell your developer.",
  ],
  "/admin/backups": [
    "Create a backup before big changes, and download it to keep a copy.",
    "Only the super admin can restore a backup.",
  ],
  "/admin/settings": [
    "Set opening hours, how far ahead people can book and the longest session.",
    "Turn on a festival season theme and birthday wishes here.",
  ],
  "/admin/profile": [
    "Update your name, photo, mobile and password.",
    "Add your date of birth to get a birthday wish from the team.",
  ],
};

/** Tips for a path: exact match first, then the closest parent route. */
export function hintsFor(path) {
  for (let p = path.replace(/\/+$/, "") || "/"; p; p = p.slice(0, p.lastIndexOf("/"))) {
    if (PAGE_HINTS[p]) return { key: p, tips: PAGE_HINTS[p] };
  }
  return null;
}
