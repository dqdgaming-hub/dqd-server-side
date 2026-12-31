import secrets
import uuid
from datetime import timedelta

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.utils import timezone


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


# ─────────────────────────── Encrypted file storage ───────────────────────────
class StoredFile(TimeStamped):
    """Every uploaded file lives here, compressed + encrypted (AES-256-GCM "DQE1" envelope, see services/crypto.py),
    never on disk. Images also get smaller variants (FileVariant). Rows from before the envelope hold Fernet tokens
    until `manage.py files_migrate --apply` converts them."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(max_length=12, default="image", db_index=True, help_text="image | backup | file")
    name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=120)
    size = models.PositiveIntegerField(default=0, help_text="Plaintext size in bytes")
    stored_size = models.PositiveBigIntegerField(default=0, help_text="Bytes at rest (compressed + encrypted)")
    sha256 = models.CharField(max_length=64, blank=True, default="", help_text="Plaintext hash (integrity + ETag)")
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    data = models.BinaryField()
    uploaded_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "stored_files"

    def __str__(self):
        return self.name


class FileVariant(models.Model):
    """A smaller rendition of an image (thumb / medium), encrypted like its parent."""

    file = models.ForeignKey(StoredFile, on_delete=models.CASCADE, related_name="variants")
    label = models.CharField(max_length=12)
    content_type = models.CharField(max_length=120, default="image/webp")
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    size = models.PositiveIntegerField(default=0)
    stored_size = models.PositiveIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True, default="")
    data = models.BinaryField()

    class Meta:
        db_table = "stored_file_variants"
        constraints = [models.UniqueConstraint(fields=["file", "label"], name="uniq_file_variant")]

    def __str__(self):
        return f"{self.file_id}:{self.label}"


# ─────────────────────────── Users & roles ───────────────────────────
# One entry per admin sidebar section, in sidebar order, using the exact sidebar name (frontend: ADMIN_NAV in App.jsx).
# (key, sidebar label, sidebar group, what it allows). Keys are stored on staff accounts, so never rename a key.
STAFF_PERMISSIONS = [
    ("dashboard", "Dashboard", "Overview", "Business overview, charts and who is online"),
    ("bookings", "Bookings", "Overview", "View, approve, create and edit bookings"),
    ("scanner", "Ticket scanner", "Overview", "Scan e-tickets and check players in"),
    ("live", "Live café", "Overview", "Update station status on the live floor"),
    ("leads", "WhatsApp bookings", "Overview", "Confirm or reject bookings that came in on WhatsApp"),
    ("screens", "Screens & spaces", "Catalogue", "Add and edit screens, seating and private spaces"),
    ("games", "Games", "Catalogue", "Add and edit games and hourly rates"),
    ("events", "Events", "Catalogue", "Add and edit events"),
    ("combos", "Combo packs", "Catalogue", "Add and edit combo packs"),
    ("happy_hours", "Happy hours", "Catalogue", "Add and edit happy-hour discounts"),
    ("menu", "Food & drinks", "Catalogue", "Add and edit the food and drinks menu"),
    ("users", "Customers", "People", "View, add, suspend and reset customer accounts"),
    ("loyalty", "Loyalty points", "People", "Add or redeem points and send points messages"),
    ("birthdays", "Birthdays", "People", "Birthday list, wishes and the birthday treat"),
    ("mail", "Mail", "Messages", "Read, reply to and send email from the shared inbox"),
    ("notify", "Notifications & emails", "Messages", "Send notifications and bulk emails to players"),
    ("feedback", "Feedback & reviews", "Messages", "Read and manage feedback"),
    ("posters", "Posters & invites", "Messages", "Design posters and invitations and publish them to a public link"),
    ("finance", "Revenue & expenses", "Business", "Revenue reports and expense entries"),
    ("visitors", "Website visitors", "System", "Website visitors, devices and who is online"),
    ("logs", "Activity logs", "System", "See everything signed-in users and visitors did"),
    ("vitals", "Vitals", "System", "Server health and performance"),
    ("backups", "Backups", "System", "Create and download backups"),
    ("settings", "Hours, season & settings", "System", "Opening hours, season theme and site settings"),
]
PERMISSION_KEYS = [p[0] for p in STAFF_PERMISSIONS]
# Sidebar sections that are never given to staff (shown locked in the staff form so the list matches the sidebar).
SUPER_ADMIN_SECTIONS = [
    ("staff", "Staff & permissions", "People", "Only the super admin can manage staff"),
    ("firewall", "Firewall", "System", "Only the super admin can change the firewall"),
]

# Funny cartoon avatars shipped with the web app (/avatars/fun-01.svg … fun-20.svg).
AVATAR_PRESETS = [f"fun-{i:02d}" for i in range(1, 21)]


def random_avatar_preset():
    return secrets.choice(AVATAR_PRESETS)


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email=None, password=None, **extra):
        if not email and not extra.get("phone"):
            raise ValueError("Email or phone is required")
        email = self.normalize_email(email).lower() if email else None
        if extra.get("phone"):
            from hub.services.phone import normalize_phone

            extra["phone"] = normalize_phone(extra["phone"]) or None
        user = self.model(email=email, **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.update(role=User.Role.SUPER_ADMIN, is_verified=True)
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, TimeStamped):
    class Role(models.TextChoices):
        USER = "user", "User"
        ADMIN = "admin", "Admin (staff)"
        SUPER_ADMIN = "super_admin", "Super Admin"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        SUSPENDED = "suspended", "Suspended"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, null=True, blank=True)
    phone = models.CharField(max_length=20, unique=True, null=True, blank=True)
    first_name = models.CharField(max_length=100, blank=True)
    last_name = models.CharField(max_length=100, blank=True)
    gender = models.CharField(max_length=20, blank=True)
    dob = models.DateField(null=True, blank=True)
    avatar = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    avatar_preset = models.CharField(max_length=20, blank=True, default=random_avatar_preset,
                                     help_text="Cartoon avatar shown until the person uploads a photo")
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.USER, db_index=True)
    permissions = models.JSONField(default=list, blank=True, help_text="Feature keys a staff admin may access")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    login_provider = models.CharField(max_length=20, default="email")
    loyalty_points = models.IntegerField(default=0)
    is_verified = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    failed_logins = models.PositiveSmallIntegerField(default=0, help_text="Wrong passwords in a row")
    total_failed_logins = models.PositiveSmallIntegerField(default=0, help_text="Wrong passwords since last success")
    locked_until = models.DateTimeField(null=True, blank=True)
    hard_locked = models.BooleanField(default=False, help_text="Locked after too many failures; reset password or admin unlock")
    created_by = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        db_table = "users"
        ordering = ["-created_at"]

    def __str__(self):
        return self.email or self.phone or str(self.id)

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip() or (self.email or self.phone or "Guest")

    @property
    def is_staff(self):
        return self.role in (self.Role.ADMIN, self.Role.SUPER_ADMIN)

    @property
    def is_super_admin(self):
        return self.role == self.Role.SUPER_ADMIN

    @property
    def is_superuser(self):
        return self.is_super_admin

    def has_feature(self, key):
        if self.status != self.Status.ACTIVE:
            return False
        if self.is_super_admin:
            return True
        return self.role == self.Role.ADMIN and key in (self.permissions or [])

    # Django-admin compatibility (not used, but keeps contrib.auth happy)
    def has_perm(self, perm, obj=None):
        return self.is_super_admin

    def has_module_perms(self, app_label):
        return self.is_super_admin


class OTP(TimeStamped):
    class Purpose(models.TextChoices):
        SIGNUP = "signup"
        RESET = "reset"
        LOGIN = "login"  # second step for staff / admin sign-in
        EMAIL = "email"  # confirm a new email address (profile → change email)

    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    target = models.CharField(max_length=254, db_index=True)
    code_hash = models.CharField(max_length=128)
    payload = models.JSONField(default=dict, blank=True)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    used = models.BooleanField(default=False)

    class Meta:
        db_table = "otps"

    @property
    def expired(self):
        return timezone.now() > self.expires_at


# ─────────────────────────── Catalogue ───────────────────────────
class GameCategory(models.Model):
    """Seeded by migration. Not editable from the admin panel."""

    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=80)
    icon = models.CharField(max_length=40, default="gamepad-2", help_text="lucide icon name")
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "game_categories"
        ordering = ["sort_order", "name"]

    def __str__(self):
        return self.name


class Publishable(TimeStamped):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        SUSPENDED = "suspended", "Suspended"

    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    image = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        abstract = True


class Game(Publishable):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    category = models.ForeignKey(GameCategory, on_delete=models.PROTECT, related_name="games")
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    default_rate = models.DecimalField(max_digits=9, decimal_places=2, help_text="Price per player per hour")
    loyalty_points = models.PositiveIntegerField(default=0, help_text="Points a player earns per hour booked")
    min_players = models.PositiveSmallIntegerField(default=1)
    max_players = models.PositiveSmallIntegerField(default=4)
    featured = models.BooleanField(default=False)

    class Meta:
        db_table = "games"
        ordering = ["-featured", "title"]

    def __str__(self):
        return self.title

    def rate_for_hour(self, hour):
        override = next((r for r in self.hour_rates.all() if r.hour == hour), None)
        return override.rate if override else self.default_rate

    def price_for_minutes(self, minutes):
        """Per-player price for a session length from the duration prices (e.g. 30 min ₹60, 1 hr ₹100, 2 hr ₹160).

        An exact match wins. Otherwise the cheapest mix of listed durations that adds up exactly (3 hr = 2 hr + 1 hr).
        None when the game has no duration prices or nothing adds up, so the per-hour rate applies instead."""
        tiers = {p.minutes: p.price for p in self.duration_prices.all()}
        if not tiers or minutes <= 0:
            return None
        if minutes in tiers:
            return tiers[minutes]
        best = {0: 0}
        for m in range(30, minutes + 1, 30):
            options = [best[m - t] + p for t, p in tiers.items() if t <= m and (m - t) in best]
            if options:
                best[m] = min(options)
        return best.get(minutes)


class GameHourRate(models.Model):
    """Optional per-hour price override (e.g. cheaper mornings)."""

    game = models.ForeignKey(Game, on_delete=models.CASCADE, related_name="hour_rates")
    hour = models.PositiveSmallIntegerField(help_text="0-23, start hour")
    rate = models.DecimalField(max_digits=9, decimal_places=2)

    class Meta:
        db_table = "game_hour_rates"
        unique_together = [("game", "hour")]
        ordering = ["hour"]


class GameDurationPrice(models.Model):
    """Price per player for a session length, e.g. 30 min ₹60, 1 hr ₹100, 2 hr ₹160."""

    game = models.ForeignKey(Game, on_delete=models.CASCADE, related_name="duration_prices")
    minutes = models.PositiveSmallIntegerField(help_text="Session length in minutes (multiples of 30)")
    price = models.DecimalField(max_digits=9, decimal_places=2, help_text="Price per player for the whole session")

    class Meta:
        db_table = "game_duration_prices"
        unique_together = [("game", "minutes")]
        ordering = ["minutes"]


class Screen(TimeStamped):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        MAINTENANCE = "maintenance", "Under maintenance"
        SUSPENDED = "suspended", "Suspended"

    class SpaceType(models.TextChoices):
        GAMING = "gaming", "Gaming screen"
        STREAMING = "streaming", "Streaming space (mini theatre)"
        TABLE = "table", "Table game (pool / snooker)"

    space_type = models.CharField(max_length=20, choices=SpaceType.choices, default=SpaceType.GAMING, db_index=True)
    name = models.CharField(max_length=80)
    description = models.TextField(blank=True)
    capacity = models.PositiveSmallIntegerField(default=4, help_text="Max players / seats")
    games = models.ManyToManyField(Game, related_name="screens", blank=True)
    runs_simulator = models.BooleanField(default=False, help_text="Gaming screens only (e.g. a PS5 with a wheel): simulator games can be "
                                                                  "booked on it too. It runs as a simulator just for that booking.")
    hourly_rate = models.DecimalField(max_digits=9, decimal_places=2, default=0, help_text="Streaming spaces: price per hour for the whole room")
    amenities = models.JSONField(default=list, blank=True)
    image = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    created_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "screens"
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def title(self):
        return self.name


class Event(Publishable):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    title = models.CharField(max_length=150)
    tagline = models.CharField(max_length=200, blank=True)
    description = models.TextField(blank=True)
    date = models.DateField(db_index=True)
    end_date = models.DateField(null=True, blank=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    price = models.DecimalField(max_digits=9, decimal_places=2, help_text="Per player")
    capacity = models.PositiveIntegerField(default=20)
    prize = models.CharField(max_length=150, blank=True)
    games = models.ManyToManyField(Game, blank=True, related_name="events")

    class Meta:
        db_table = "events"
        ordering = ["date", "start_time"]

    def __str__(self):
        return self.title


class ComboPack(Publishable):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=9, decimal_places=2, help_text="Price for the whole pack")
    original_price = models.DecimalField(max_digits=9, decimal_places=2, null=True, blank=True)
    duration_hours = models.PositiveSmallIntegerField(default=2)
    loyalty_points = models.PositiveIntegerField(default=0, help_text="Points a player earns per booking")
    max_players = models.PositiveSmallIntegerField(default=4)
    games = models.ManyToManyField(Game, blank=True, related_name="combos")
    perks = models.JSONField(default=list, blank=True, help_text="List of short perk strings")

    class Meta:
        db_table = "combo_packs"
        ordering = ["price"]

    def __str__(self):
        return self.title


class HappyHour(TimeStamped):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    title = models.CharField(max_length=120)
    description = models.CharField(max_length=255, blank=True)
    days = models.JSONField(default=list, help_text="Weekdays 0=Mon … 6=Sun; empty = every day")
    start_time = models.TimeField()
    end_time = models.TimeField()
    discount_percent = models.PositiveSmallIntegerField(default=20)
    games = models.ManyToManyField(Game, blank=True, related_name="happy_hours", help_text="Empty = all games")
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "happy_hours"
        ordering = ["start_time"]

    def __str__(self):
        return self.title


# ─────────────────────────── Bookings ───────────────────────────
def make_booking_code():
    from hub.constants import BOOKING_CODE_ALPHABET, BOOKING_CODE_LENGTH

    return "DQD-" + "".join(secrets.choice(BOOKING_CODE_ALPHABET) for _ in range(BOOKING_CODE_LENGTH))


class Booking(TimeStamped):
    class Kind(models.TextChoices):
        GAME = "game", "Game"
        EVENT = "event", "Event"
        COMBO = "combo", "Combo pack"
        SPACE = "space", "Streaming space"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        CANCELLED = "cancelled", "Cancelled"
        CHECKED_IN = "checked_in", "Checked in"
        COMPLETED = "completed", "Completed"

    class Payment(models.TextChoices):
        UNPAID = "unpaid", "Unpaid"
        PAID = "paid", "Paid"
        REFUNDED = "refunded", "Refunded"

    ACTIVE_STATUSES = (Status.PENDING, Status.APPROVED, Status.CHECKED_IN)

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=12, unique=True, default=make_booking_code)
    kind = models.CharField(max_length=10, choices=Kind.choices, db_index=True)
    game = models.ForeignKey(Game, null=True, blank=True, on_delete=models.PROTECT, related_name="bookings")
    event = models.ForeignKey(Event, null=True, blank=True, on_delete=models.PROTECT, related_name="bookings")
    combo = models.ForeignKey(ComboPack, null=True, blank=True, on_delete=models.PROTECT, related_name="bookings")
    screen = models.ForeignKey(Screen, null=True, blank=True, on_delete=models.SET_NULL, related_name="bookings")
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="bookings")
    guest_name = models.CharField(max_length=120, blank=True)
    guest_phone = models.CharField(max_length=20, blank=True)
    guest_email = models.EmailField(blank=True)
    start_at = models.DateTimeField(db_index=True)
    end_at = models.DateTimeField(db_index=True)
    players = models.PositiveSmallIntegerField(default=1)
    subtotal = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    discount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    price_breakdown = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    payment_status = models.CharField(max_length=20, choices=Payment.choices, default=Payment.UNPAID)
    payment_method = models.CharField(max_length=30, blank=True)
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True,
                                      help_text="What the customer actually paid, entered by staff (empty = the booking total)")
    source = models.CharField(max_length=20, default="online")  # online | admin
    notes = models.TextField(blank=True)
    admin_note = models.TextField(blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    approved_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    approved_at = models.DateTimeField(null=True, blank=True)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    points_awarded = models.IntegerField(default=0)
    points_redeemed = models.IntegerField(default=0, help_text="Loyalty points the player claimed on this booking")

    class Meta:
        db_table = "bookings"
        ordering = ["-created_at"]

    def __str__(self):
        return self.code

    @property
    def item(self):
        if self.kind == self.Kind.SPACE:
            return self.screen
        return self.game or self.event or self.combo

    @property
    def item_title(self):
        item = self.item
        return getattr(item, "title", "") if item else ""

    @property
    def customer_name(self):
        return self.user.full_name if self.user else (self.guest_name or "Guest")

    @property
    def customer_email(self):
        return (self.user.email if self.user else None) or self.guest_email or None

    @property
    def customer_phone(self):
        return (self.user.phone if self.user else None) or self.guest_phone or ""

    @property
    def hours(self):
        """Session length in hours, to the half hour (0.5, 1, 1.5 …); whole numbers come back as int."""
        h = max(0.5, round((self.end_at - self.start_at) / timedelta(minutes=30)) / 2)
        return int(h) if h == int(h) else h


class BookingPlayer(models.Model):
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="player_list")
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, blank=True)

    class Meta:
        db_table = "booking_players"


class LoyaltyTransaction(TimeStamped):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="loyalty")
    points = models.IntegerField()
    reason = models.CharField(max_length=200)
    booking = models.ForeignKey(Booking, null=True, blank=True, on_delete=models.SET_NULL)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "loyalty_transactions"
        ordering = ["-created_at"]


# ─────────────────────────── Tracking & logs ───────────────────────────
class Visitor(TimeStamped):
    """A browser/device seen on the site (anonymous id kept in localStorage)."""

    visitor_id = models.CharField(max_length=64, unique=True)
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="visitors")
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    device_type = models.CharField(max_length=20, blank=True)
    device = models.CharField(max_length=80, blank=True)
    os = models.CharField(max_length=60, blank=True)
    browser = models.CharField(max_length=60, blank=True)
    screen = models.CharField(max_length=20, blank=True)
    language = models.CharField(max_length=20, blank=True)
    timezone = models.CharField(max_length=60, blank=True)
    browser_email = models.EmailField(blank=True)
    visits = models.PositiveIntegerField(default=1, help_text="Sessions (a new one after 30 minutes away)")
    page_views = models.PositiveIntegerField(default=1)
    first_path = models.CharField(max_length=255, blank=True, help_text="Landing page")
    last_path = models.CharField(max_length=255, blank=True)
    referrer = models.CharField(max_length=255, blank=True, help_text="Site they came from (first visit)")

    class Meta:
        db_table = "visitors"
        ordering = ["-updated_at"]


class VisitStat(models.Model):
    """Per-day tally of the website traffic (for the admin chart)."""

    date = models.DateField(unique=True)
    views = models.PositiveIntegerField(default=0)
    visitors = models.PositiveIntegerField(default=0, help_text="Unique browsers that day")
    new_visitors = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "visit_stats"
        ordering = ["-date"]


class GuestLead(TimeStamped):
    """Someone who pressed 'Book on WhatsApp' and went to WhatsApp.

    Stage shown to staff (derived, so older rows need no data migration):
      new        status=pending, not contacted yet
      contacted  status=pending, staff replied / marked contacted
      converted  status=confirmed (a booking was created from it)
      lost       status=rejected
    """

    EMAIL_SOURCES = [("typed", "Typed"), ("google", "Google"), ("account", "Account")]
    STAGES = ("new", "contacted", "converted", "lost")

    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    visitor = models.ForeignKey(Visitor, null=True, blank=True, on_delete=models.SET_NULL, related_name="leads")
    user = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="guest_leads",
                             help_text="Signed-in player who sent the request")
    name = models.CharField(max_length=120, blank=True)
    email_source = models.CharField(max_length=10, blank=True, choices=EMAIL_SOURCES,
                                    help_text="Where the email came from: typed in the form, Google sign-in, or their account")
    notes = models.TextField(blank=True, help_text="Staff notes")
    kind = models.CharField(max_length=10)
    item_id = models.CharField(max_length=40, blank=True)
    item_title = models.CharField(max_length=150, blank=True)
    date = models.DateField(null=True, blank=True)
    time = models.CharField(max_length=10, blank=True)
    hours = models.DecimalField(max_digits=4, decimal_places=1, null=True, blank=True, help_text="Session length they asked for")
    players = models.PositiveSmallIntegerField(default=1)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    device_type = models.CharField(max_length=20, blank=True)
    os = models.CharField(max_length=60, blank=True)
    browser = models.CharField(max_length=60, blank=True)
    browser_email = models.EmailField(blank=True)
    contacted = models.BooleanField(default=False)
    status = models.CharField(max_length=12, default="pending", db_index=True,
                              choices=[("pending", "Waiting"), ("confirmed", "Confirmed"), ("rejected", "Rejected")])
    booking = models.ForeignKey("Booking", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    handled_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "guest_leads"
        ordering = ["-created_at"]

    @property
    def stage(self):
        if self.status == "confirmed":
            return "converted"
        if self.status == "rejected":
            return "lost"
        return "contacted" if self.contacted else "new"

    @property
    def contact_email(self):
        return self.email or self.browser_email


class ActivityLog(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    actor = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    actor_label = models.CharField(max_length=200, blank=True)
    action = models.CharField(max_length=60, db_index=True)
    category = models.CharField(max_length=30, db_index=True, default="system")
    target = models.CharField(max_length=200, blank=True)
    meta = models.JSONField(default=dict, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    level = models.CharField(max_length=10, default="info")  # info | warning | error

    class Meta:
        db_table = "activity_logs"
        ordering = ["-created_at"]


class ViewStat(models.Model):
    """Daily view counters (no personal data): website pages by path, and opens of each game or event.
    Counted only for visitors who accepted tracking on the cookie banner (same gate as Visitor)."""

    class Scope(models.TextChoices):
        PAGE = "page", "Page"
        GAME = "game", "Game"
        EVENT = "event", "Event"

    date = models.DateField(db_index=True)
    scope = models.CharField(max_length=8, choices=Scope.choices)
    key = models.CharField(max_length=120, help_text="Page path, or the game / event public id")
    views = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "view_stats"
        ordering = ["-date"]
        constraints = [models.UniqueConstraint(fields=["date", "scope", "key"], name="view_stat_unique_day")]
        indexes = [models.Index(fields=["scope", "date"], name="view_stats_scope_date_idx")]


class ErrorReport(models.Model):
    """A crash: an unhandled server exception (HTTP 500) or a crash in a visitor's browser.
    Identical unresolved crashes are grouped (occurrences). Never stores request bodies, passwords or tokens."""

    class Source(models.TextChoices):
        SERVER = "server", "Server"
        BROWSER = "browser", "Browser"

    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(default=timezone.now, db_index=True)
    source = models.CharField(max_length=8, choices=Source.choices, db_index=True)
    fingerprint = models.CharField(max_length=40, db_index=True)
    occurrences = models.PositiveIntegerField(default=1)
    path = models.CharField(max_length=200, blank=True)
    method = models.CharField(max_length=10, blank=True)
    status = models.PositiveSmallIntegerField(null=True, blank=True)
    exc_type = models.CharField(max_length=120, blank=True)
    message = models.CharField(max_length=300, blank=True)
    traceback = models.TextField(blank=True)
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    user_agent = models.CharField(max_length=300, blank=True)
    release = models.CharField(max_length=40, blank=True)
    resolved = models.BooleanField(default=False, db_index=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "error_reports"
        ordering = ["-last_seen_at"]


# ─────────────────────────── Finance ───────────────────────────
class FinanceEntry(TimeStamped):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    class Kind(models.TextChoices):
        INCOME = "income", "Income"
        EXPENSE = "expense", "Expense"

    date = models.DateField(db_index=True)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    category = models.CharField(max_length=60, blank=True)
    title = models.CharField(max_length=150)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "finance_entries"
        ordering = ["-date", "-created_at"]


class BackupRecord(TimeStamped):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    kind = models.CharField(max_length=20)  # manual | monthly | restore
    period = models.CharField(max_length=20, blank=True)  # e.g. 2026-10 for monthly
    file_name = models.CharField(max_length=200)
    size = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, default="ok")
    detail = models.TextField(blank=True)
    file = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
                             help_text="The backup itself, encrypted in the database (restore uploads are never stored)")
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "backup_records"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["kind", "period"], condition=models.Q(kind="monthly"), name="one_monthly_backup_per_period"
            )
        ]


# ─────────────────────────── Site settings, seasons, birthdays ───────────────────────────
class SiteSetting(models.Model):
    """Singleton (pk=1) of super-admin switches."""

    class SeasonMode(models.TextChoices):
        AUTO = "auto", "Automatic (by calendar)"
        MANUAL = "manual", "Force a season"
        OFF = "off", "Off"

    class SlotGap(models.IntegerChoices):
        HOUR = 60, "Every hour"
        HALF = 30, "Every 30 minutes"
        QUARTER = 15, "Every 15 minutes"
        OWN = 0, "Only my own times"

    open_hour = models.PositiveSmallIntegerField(default=15, help_text="Opening hour, 0-23 (15 = 3 PM)")
    close_hour = models.PositiveSmallIntegerField(default=3, help_text="Closing hour, 0-23; smaller than open_hour means after midnight (3 = 3 AM)")
    # Booking start times (services/timings.py)
    slot_minutes = models.PositiveSmallIntegerField(default=SlotGap.HOUR, choices=SlotGap.choices, help_text="Gap between the start times customers can pick")
    custom_times = models.JSONField(default=list, blank=True, help_text="Your own start times: [{time: 'HH:MM', days: [0-6] or [], date: 'YYYY-MM-DD' or null}]")
    any_time = models.BooleanField(default=True, help_text="Customers may type their own start time (inside opening hours)")
    season_mode = models.CharField(max_length=10, choices=SeasonMode.choices, default=SeasonMode.AUTO)
    manual_season = models.CharField(max_length=30, blank=True)
    season_dates = models.JSONField(default=dict, blank=True, help_text="Overrides: {season_key: 'YYYY-MM-DD'}")
    disabled_seasons = models.JSONField(default=list, blank=True)
    annual_function_date = models.DateField(null=True, blank=True)
    birthday_wishes = models.BooleanField(default=True)
    birthday_discount_percent = models.PositiveSmallIntegerField(default=10, help_text="Birthday treat for players, 0 = off")
    birthday_discount_window = models.PositiveSmallIntegerField(default=3, help_text="Days before/after the birthday the treat is valid")
    closed_on = models.DateField(null=True, blank=True, help_text="Closed for the day (the switch resets itself the next day)")
    closed_note = models.CharField(max_length=160, blank=True, help_text="Reason shown to visitors, e.g. Staff holiday")
    loyalty_claim_min = models.PositiveIntegerField(default=100, help_text="Points needed before a player can claim them")
    loyalty_point_value = models.DecimalField(max_digits=6, decimal_places=2, default=1, help_text="Rupees per point when claimed")
    google_review_url = models.URLField(blank=True, help_text="Link that opens your Google review form")
    show_stats = models.BooleanField(default=True, help_text="Show visitors / bookings / happy customers on the home page")
    stats_base_visitors = models.PositiveIntegerField(default=0, help_text="Visitors before this website (added to the live count)")
    stats_base_bookings = models.PositiveIntegerField(default=0, help_text="Bookings before this website")
    stats_base_customers = models.PositiveIntegerField(default=0, help_text="Happy customers before this website")
    active_season = models.CharField(max_length=30, blank=True, help_text="Last season seen by the daily season check")
    festival_check = models.JSONField(default=dict, blank=True,
                                      help_text="Last Calendarific comparison: {checked_at, years, results: {year: {key: {ours, api, match}}}, error}")
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey("User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "site_settings"

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class BirthdayWish(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="birthday_wishes")
    year = models.PositiveSmallIntegerField()
    message_key = models.CharField(max_length=40, blank=True)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "birthday_wishes"
        unique_together = [("user", "year")]


# ─────────────────────────── Food & drinks ───────────────────────────
class MenuItem(Publishable):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    class Category(models.TextChoices):
        BURGERS = "burgers", "Burgers"
        LOADED = "loaded", "Loaded fries & nachos"
        FRIES = "fries", "Fries & sides"
        SNACKS = "snacks", "Snacks & bites"
        SANDWICHES = "sandwiches", "Sandwiches & wraps"
        MOJITOS = "mojitos", "Mojitos & mocktails"
        ICED_TEA = "iced_tea", "Iced tea & coolers"
        SHAKES = "shakes", "Shakes"
        COFFEE = "coffee", "Coffee & hot drinks"
        SOFT_DRINKS = "soft_drinks", "Soft drinks & water"
        DESSERTS = "desserts", "Desserts"

    name = models.CharField(max_length=120)
    category = models.CharField(max_length=20, choices=Category.choices, db_index=True)
    description = models.CharField(max_length=255, blank=True)
    price = models.DecimalField(max_digits=8, decimal_places=2, help_text="Selling price")
    original_price = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True,
                                         help_text="Optional: price before discount (shown struck through)")
    is_veg = models.BooleanField(default=True)
    spicy = models.BooleanField(default=False)
    popular = models.BooleanField(default=False)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "menu_items"
        ordering = ["category", "sort_order", "name"]

    def __str__(self):
        return self.name

    @property
    def title(self):
        return self.name


class Feedback(TimeStamped):
    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    class Status(models.TextChoices):
        NEW = "new", "New"
        READ = "read", "Read"
        RESOLVED = "resolved", "Resolved"

    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="feedback")
    name = models.CharField(max_length=120, blank=True)
    contact = models.CharField(max_length=254, blank=True, help_text="Email or mobile, optional")
    rating = models.PositiveSmallIntegerField(null=True, blank=True)
    message = models.TextField(blank=True)
    sent_to_google = models.BooleanField(default=False)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.NEW, db_index=True)
    published = models.BooleanField(default=False, db_index=True, help_text="Show on the public Reviews page")
    admin_note = models.CharField(max_length=500, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "feedback"
        ordering = ["-created_at"]


# ─────────────────────────── Live café (3D floor status) ───────────────────────────
class LiveStation(models.Model):
    """One place on the café floor whose live status visitors can see (PS5 stations, theatre, pool table, counter, kitchen).

    Status is set by staff (manual updates are the source of truth). `screen` optionally links a bookable Screen so
    booking/QR check-in can drive it automatically later.
    """

    class Kind(models.TextChoices):
        PS5 = "ps5", "PS5 station"
        STREAM = "stream", "Streaming theatre"
        POOL = "pool", "Pool / snooker table"
        COUNTER = "counter", "Main counter"
        KITCHEN = "kitchen", "Kitchen"

    class Status(models.TextChoices):
        AVAILABLE = "available", "Available"
        OCCUPIED = "occupied", "Occupied"
        RESERVED = "reserved", "Reserved"
        MAINTENANCE = "maintenance", "Maintenance"
        CLOSED = "closed", "Closed"

    code = models.CharField(max_length=20, unique=True, help_text="Stable id, e.g. PS5-01")
    name = models.CharField(max_length=60)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    zone = models.CharField(max_length=20, help_text="ps5 | theatre | counter | pool")
    modes = models.JSONField(default=list, blank=True, help_text='Allowed modes, e.g. ["ps5", "simulator"]')
    capacity = models.PositiveSmallIntegerField(default=3)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.AVAILABLE, db_index=True)
    mode = models.CharField(max_length=20, blank=True)
    players = models.PositiveSmallIntegerField(default=0)
    activity = models.CharField(max_length=120, blank=True, help_text="Game / movie / match title or kitchen activity (public)")
    session_started_at = models.DateTimeField(null=True, blank=True)
    expected_free_at = models.DateTimeField(null=True, blank=True, help_text="Reserved until / expected to be free")
    note = models.CharField(max_length=160, blank=True, help_text="Staff-only note (never public)")
    screen = models.ForeignKey(Screen, null=True, blank=True, on_delete=models.SET_NULL, related_name="live_stations",
                               help_text="The bookable screen / space behind this place (its name, seats and on/off switch)")
    source = models.CharField(max_length=10, default="manual", choices=[("manual", "Staff"), ("booking", "Booking")],
                              help_text="Who set the current status: staff, or the booking sync")
    booking = models.ForeignKey("Booking", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    skip_booking = models.UUIDField(null=True, blank=True, help_text="Booking staff took over manually (sync leaves it alone)")
    sort_order = models.PositiveSmallIntegerField(default=0)
    version = models.PositiveIntegerField(default=0, help_text="Bumped on every change (optimistic locking)")
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "live_stations"
        ordering = ["sort_order", "code"]

    def __str__(self):
        return self.code


class LiveStatusEvent(models.Model):
    """Audit trail of every live status change (who, what, when)."""

    station = models.ForeignKey(LiveStation, on_delete=models.CASCADE, related_name="events")
    event = models.CharField(max_length=40, db_index=True)
    from_status = models.CharField(max_length=12, blank=True)
    to_status = models.CharField(max_length=12, blank=True)
    data = models.JSONField(default=dict, blank=True)
    duration_seconds = models.PositiveIntegerField(null=True, blank=True, help_text="Session length when a session ends")
    actor = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    actor_label = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "live_status_events"
        ordering = ["-created_at"]


class LoginSession(models.Model):
    """One sign-in (password, Google or signup): where and on what device, and when it was last active.

    The session id travels inside the JWT (claim "sid"), so every authenticated request can refresh last_seen_at.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="login_sessions")
    method = models.CharField(max_length=20, default="password")
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    device_type = models.CharField(max_length=20, blank=True)
    device = models.CharField(max_length=80, blank=True)
    os = models.CharField(max_length=60, blank=True)
    browser = models.CharField(max_length=60, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    last_seen_at = models.DateTimeField(default=timezone.now, db_index=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "login_sessions"
        ordering = ["-last_seen_at"]


class FirewallRule(models.Model):
    """Allow / block an IP address or CIDR range. Automatic bans come from the firewall middleware."""

    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")
    class Action(models.TextChoices):
        BLOCK = "block", "Block"
        ALLOW = "allow", "Always allow"

    ip = models.CharField(max_length=64, db_index=True, help_text="IP address or range, e.g. 203.0.113.7 or 203.0.113.0/24")
    action = models.CharField(max_length=10, choices=Action.choices, default=Action.BLOCK)
    reason = models.CharField(max_length=200, blank=True)
    source = models.CharField(max_length=10, default="manual", help_text="manual | auto")
    active = models.BooleanField(default=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "firewall_rules"
        ordering = ["-created_at"]


# ─────────────────────────── Messages to players ───────────────────────────
class Broadcast(TimeStamped):
    """One message sent by the team (or the festival greeter) to many players — in-app and/or email."""

    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    subject = models.CharField(max_length=150)
    message = models.TextField()
    channels = models.JSONField(default=list, help_text='["in_app", "email"]')
    audience = models.JSONField(default=dict, blank=True, help_text="Who it was for (scope + filters), for the record")
    recipient_ids = models.JSONField(default=list, blank=True)
    emailed_ids = models.JSONField(default=list, blank=True, help_text="Recipients already emailed (resumes after the daily limit)")
    recipients = models.PositiveIntegerField(default=0)
    emailed = models.PositiveIntegerField(default=0)
    attachment = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    link = models.CharField(max_length=255, blank=True)
    template = models.CharField(max_length=40, default="broadcast")
    context = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=10, default="sending", help_text="sending | paused | sent | failed")
    source = models.CharField(max_length=10, default="admin", help_text="admin | season")
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "broadcasts"
        ordering = ["-created_at"]


class Notification(models.Model):
    """In-app notification shown in the player's bell."""

    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    broadcast = models.ForeignKey(Broadcast, null=True, blank=True, on_delete=models.CASCADE, related_name="items")
    title = models.CharField(max_length=150)
    body = models.TextField(blank=True)
    link = models.CharField(max_length=255, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "notifications"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "read_at"])]


class SeasonGreeting(models.Model):
    """Who already got the festival greeting this year (so nobody is mailed twice)."""

    season = models.CharField(max_length=30)
    year = models.PositiveSmallIntegerField()
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    audience = models.CharField(max_length=10, help_text="staff | customer")
    message_key = models.CharField(max_length=40, blank=True)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "season_greetings"
        unique_together = [("season", "year", "user")]


class EmailLog(models.Model):
    """One row per email recipient — counts against the daily / monthly email limit (Resend plan)."""

    to = models.CharField(max_length=254)
    subject = models.CharField(max_length=200, blank=True)
    template = models.CharField(max_length=40, blank=True)
    kind = models.CharField(max_length=10, default="bulk", help_text="critical (codes, tickets) | bulk")
    status = models.CharField(max_length=10, default="sent", help_text="sent | blocked | failed")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "email_log"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "created_at"])]


# ─────────────────────────── Posters & invitations ───────────────────────────
class Poster(TimeStamped):
    """A poster or invitation designed in the admin editor. The scene is the editor's JSON (layers, background);
    publishing stores a rendered PNG and opens a public page at /p/<slug>. The slug never changes, so printed
    QR codes keep working after a rename."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"

    class Cta(models.TextChoices):
        NONE = "none", "No button"
        BOOK = "book", "Book now"
        WHATSAPP = "whatsapp", "RSVP on WhatsApp"
        LINK = "link", "Custom link"

    uid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    slug = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120, help_text="Name in the admin list (not shown publicly)")
    width = models.PositiveIntegerField(default=1080)
    height = models.PositiveIntegerField(default=1350)
    scene = models.JSONField(default=dict, blank=True, help_text="Editor scene: background and layers")
    thumbnail = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    assets = models.ManyToManyField(StoredFile, blank=True, related_name="+", help_text="Images uploaded into the design")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, db_index=True)
    title = models.CharField(max_length=120, blank=True, help_text="Public page heading")
    description = models.TextField(blank=True, max_length=600)
    cta_kind = models.CharField(max_length=10, choices=Cta.choices, default=Cta.NONE)
    cta_label = models.CharField(max_length=40, blank=True)
    cta_url = models.CharField(max_length=255, blank=True)
    image = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
                              help_text="Published high-resolution PNG")
    preview = models.ForeignKey(StoredFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
                                help_text="Published WebP for link previews (og:image)")
    published_at = models.DateTimeField(null=True, blank=True)
    views = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        db_table = "posters"
        ordering = ["-updated_at"]

    def __str__(self):
        return self.name
