from decimal import Decimal
from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from hub import models as m
from hub.services.booking import event_seats_left
from hub.services.phone import normalize_phone


def file_url(f):
    """Public URL of a stored image. Accepts the file or just its id (pass `obj.image_id` so the image blob is never
    loaded from the database). Smaller copies: <url>/thumb (320 px) and <url>/medium (800 px)."""
    pk = getattr(f, "pk", f)
    return f"{settings.API_PUBLIC_URL}/api/files/{pk}" if pk else None


class PublicId(serializers.Serializer):
    """`id` in every API payload is the record's public UUID (numeric primary keys never leave the server)."""

    id = serializers.UUIDField(source="uid", read_only=True)


def by_uid(model, many=False, **kw):
    """Relation written and read by public UUID."""
    return serializers.SlugRelatedField(slug_field="uid", queryset=model.objects.all(), many=many, **kw)


class AuditMixin(serializers.Serializer):
    """Adds created/updated by + timestamps — only for staff requests (never leaks staff names publicly)."""

    def get_fields(self):
        fields = super().get_fields()
        req = self.context.get("request")
        user = getattr(req, "user", None)
        if not (user and user.is_authenticated and getattr(user, "is_staff", False)):
            return fields
        names = {f.name for f in self.Meta.model._meta.get_fields()}
        for who in ("created_by", "updated_by"):
            if who in names:
                fields[f"{who}_name"] = serializers.CharField(source=f"{who}.full_name", default=None, read_only=True)
        for ts in ("created_at", "updated_at"):
            if ts in names and ts not in fields:
                fields[ts] = serializers.DateTimeField(read_only=True)
        return fields


class ImageMixin(serializers.Serializer):
    image_url = serializers.SerializerMethodField()

    def get_image_url(self, obj):
        return file_url(obj.image_id)


# ───────────────────────── users ─────────────────────────
class AvatarMixin(serializers.Serializer):
    """avatar_url = uploaded photo (or null); avatar_preset = the cartoon shown when there is no photo."""

    avatar_url = serializers.SerializerMethodField()

    def get_avatar_url(self, obj):
        return file_url(obj.avatar_id)

    def validate_avatar_preset(self, v):
        if v not in m.AVATAR_PRESETS:
            raise serializers.ValidationError("Pick one of the cartoon avatars.")
        return v


class MeSerializer(AvatarMixin, serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    birthday = serializers.SerializerMethodField()

    class Meta:
        model = m.User
        fields = ["id", "email", "phone", "first_name", "last_name", "full_name", "gender", "dob", "role",
                  "permissions", "status", "loyalty_points", "avatar_url", "avatar_preset", "login_provider",
                  "is_verified", "created_at", "birthday"]
        read_only_fields = ["id", "role", "permissions", "status", "loyalty_points", "login_provider", "is_verified",
                            "created_at", "email"]

    def get_birthday(self, obj):
        """Birthday status for greetings: is it today, days to go, and the player's birthday treat."""
        from hub.services import birthday_offer

        dob = birthday_offer.as_date(obj.dob)
        if not dob:
            return None
        today = timezone.localdate()
        nxt = birthday_offer.next_birthday(dob, today)
        return {"today": nxt == today, "days_to_go": (nxt - today).days, "next": nxt.isoformat(),
                "turning": nxt.year - dob.year, "offer": birthday_offer.offer(obj)}

    def validate_phone(self, v):
        if not v:
            return None
        p = normalize_phone(v)
        if not p:
            raise serializers.ValidationError("Enter a valid mobile number.")
        if m.User.objects.filter(phone=p).exclude(pk=self.instance.pk if self.instance else None).exists():
            raise serializers.ValidationError("This number is already linked to another account.")
        return p


class AdminUserSerializer(MeSerializer):
    bookings_count = serializers.IntegerField(read_only=True, default=0)

    class Meta(MeSerializer.Meta):
        fields = MeSerializer.Meta.fields + ["bookings_count", "last_login", "updated_at", "hard_locked", "locked_until"]
        read_only_fields = ["id", "role", "permissions", "loyalty_points", "login_provider", "created_at", "last_login",
                            "updated_at", "hard_locked", "locked_until"]

    def validate_email(self, v):
        if not v:
            return None
        v = v.lower()
        if m.User.objects.filter(email__iexact=v).exclude(pk=self.instance.pk if self.instance else None).exists():
            raise serializers.ValidationError("Another account already uses this email.")
        return v


class UserMiniSerializer(AvatarMixin, serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)

    class Meta:
        model = m.User
        fields = ["id", "full_name", "email", "phone", "loyalty_points", "role", "avatar_url", "avatar_preset"]


# ───────────────────────── catalogue ─────────────────────────
class CategorySerializer(PublicId, serializers.ModelSerializer):
    games_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = m.GameCategory
        fields = ["id", "slug", "name", "icon", "games_count"]


class HourRateSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.GameHourRate
        fields = ["hour", "rate"]


class DurationPriceSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.GameDurationPrice
        fields = ["minutes", "price"]


class GameSerializer(PublicId, AuditMixin, ImageMixin, serializers.ModelSerializer):
    category = by_uid(m.GameCategory)
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    category_icon = serializers.CharField(source="category.icon", read_only=True)
    hour_rates = HourRateSerializer(many=True, read_only=True)
    duration_prices = DurationPriceSerializer(many=True, read_only=True)
    screens_count = serializers.SerializerMethodField()

    class Meta:
        model = m.Game
        fields = ["id", "category", "category_name", "category_slug", "category_icon", "title", "description", "default_rate", "loyalty_points",
                  "min_players", "max_players", "featured", "status", "image_url", "hour_rates", "duration_prices", "screens_count",
                  "created_at"]

    def get_screens_count(self, obj):
        return obj.screens.filter(status="active").count()


class GameMiniSerializer(PublicId, ImageMixin, serializers.ModelSerializer):
    class Meta:
        model = m.Game
        fields = ["id", "title", "image_url", "default_rate"]


class ScreenSerializer(PublicId, AuditMixin, ImageMixin, serializers.ModelSerializer):
    live_code = serializers.SerializerMethodField(help_text="Live café place driven by this screen, if any")

    def get_live_code(self, obj):
        st = next(iter(obj.live_stations.all()), None)
        return st.code if st else None

    games = by_uid(m.Game, many=True, required=False)
    game_titles = serializers.SerializerMethodField()
    title = serializers.CharField(source="name", read_only=True)

    class Meta:
        model = m.Screen
        fields = ["id", "space_type", "name", "title", "description", "capacity", "games", "game_titles", "hourly_rate",
                  "amenities", "image_url", "status", "live_code", "runs_simulator", "created_at"]

    # A screen behind a fixed place on the live café floor keeps the type of that place (it can be renamed freely).
    LIVE_KIND_TYPE = {"ps5": "gaming", "stream": "streaming", "pool": "table"}

    def validate(self, attrs):
        st = attrs.get("space_type", getattr(self.instance, "space_type", "gaming"))
        place = next(iter(self.instance.live_stations.all()), None) if self.instance else None
        fixed = self.LIVE_KIND_TYPE.get(place.kind) if place else None
        if fixed and st != fixed:
            raise serializers.ValidationError({"space_type": f"{self.instance.name} is a fixed place on the live café floor, so it stays a "
                                                             f"{dict(m.Screen.SpaceType.choices)[fixed].lower()}. You can still rename it."})
        if st != "gaming":
            attrs["runs_simulator"] = False  # only gaming screens (PS5 / TV) double as a simulator
        rate = attrs.get("hourly_rate", getattr(self.instance, "hourly_rate", 0))
        if st == "streaming" and not rate:
            raise serializers.ValidationError({"hourly_rate": "Set an hourly price for the streaming space."})
        return attrs

    def get_game_titles(self, obj):
        return [g.title for g in obj.games.all()]


class EventSerializer(PublicId, AuditMixin, ImageMixin, serializers.ModelSerializer):
    games = by_uid(m.Game, many=True, required=False)
    seats_left = serializers.SerializerMethodField()
    is_past = serializers.SerializerMethodField()

    class Meta:
        model = m.Event
        fields = ["id", "title", "tagline", "description", "date", "end_date", "start_time", "end_time", "price",
                  "capacity", "prize", "games", "status", "image_url", "seats_left", "is_past", "created_at"]

    def get_seats_left(self, obj):
        return event_seats_left(obj)

    def get_is_past(self, obj):
        return (obj.end_date or obj.date) < timezone.localdate()


class ComboSerializer(PublicId, AuditMixin, ImageMixin, serializers.ModelSerializer):
    games = by_uid(m.Game, many=True, required=False)
    game_titles = serializers.SerializerMethodField()

    class Meta:
        model = m.ComboPack
        fields = ["id", "title", "description", "price", "original_price", "duration_hours", "loyalty_points", "max_players", "games",
                  "game_titles", "perks", "status", "image_url", "created_at"]

    def get_game_titles(self, obj):
        return [g.title for g in obj.games.all()]


class MenuItemSerializer(PublicId, AuditMixin, ImageMixin, serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)

    class Meta:
        model = m.MenuItem
        fields = ["id", "name", "title", "category", "category_label", "description", "price", "original_price", "is_veg", "spicy", "popular",
                  "sort_order", "status", "image_url", "created_at"]
        read_only_fields = ["title"]

    def to_internal_value(self, data):
        # Forms send an empty box as "" — treat it as "no original price".
        if hasattr(data, "copy") and data.get("original_price") in ("", "null"):
            data = data.copy()
            data["original_price"] = None
        return super().to_internal_value(data)

    def validate(self, attrs):
        price = attrs.get("price", getattr(self.instance, "price", None))
        original = attrs.get("original_price", getattr(self.instance, "original_price", None))
        if original is not None and price is not None and original <= price:
            raise serializers.ValidationError({"original_price": "The original price should be higher than the selling price (or leave it empty)."})
        return attrs


class HappyHourSerializer(PublicId, AuditMixin, serializers.ModelSerializer):
    games = by_uid(m.Game, many=True, required=False)
    game_titles = serializers.SerializerMethodField()
    live_now = serializers.SerializerMethodField()

    class Meta:
        model = m.HappyHour
        fields = ["id", "title", "description", "days", "start_time", "end_time", "discount_percent", "games",
                  "game_titles", "is_active", "live_now", "created_at"]

    def get_game_titles(self, obj):
        return [g.title for g in obj.games.all()]

    def get_live_now(self, obj):
        now = timezone.localtime()
        return obj.is_active and (not obj.days or now.weekday() in obj.days) and obj.start_time <= now.time() < obj.end_time

    def validate(self, attrs):
        s, e = attrs.get("start_time", getattr(self.instance, "start_time", None)), attrs.get("end_time", getattr(self.instance, "end_time", None))
        if s and e and s >= e:
            raise serializers.ValidationError({"end_time": "End time must be after start time."})
        days = attrs.get("days")
        if days is not None and any(d not in range(7) for d in days):
            raise serializers.ValidationError({"days": "Days must be 0 (Mon) to 6 (Sun)."})
        return attrs


# ───────────────────────── bookings ─────────────────────────
class PlayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.BookingPlayer
        fields = ["name", "phone"]


class BookingSerializer(serializers.ModelSerializer):
    game = serializers.SlugRelatedField(slug_field="uid", read_only=True)
    event = serializers.SlugRelatedField(slug_field="uid", read_only=True)
    combo = serializers.SlugRelatedField(slug_field="uid", read_only=True)
    screen = serializers.SlugRelatedField(slug_field="uid", read_only=True)
    item_title = serializers.CharField(read_only=True)
    item_image = serializers.SerializerMethodField()
    customer_name = serializers.CharField(read_only=True)
    customer_email = serializers.CharField(read_only=True)
    customer_phone = serializers.CharField(read_only=True)
    screen_name = serializers.CharField(source="screen.name", read_only=True, default=None)
    player_list = PlayerSerializer(many=True, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    user = UserMiniSerializer(read_only=True)
    hours = serializers.FloatField(read_only=True)  # half hours count: 1.5

    class Meta:
        model = m.Booking
        fields = ["id", "code", "kind", "item_title", "item_image", "game", "event", "combo", "screen", "screen_name",
                  "user", "customer_name", "customer_email", "customer_phone", "guest_name", "guest_phone",
                  "guest_email", "start_at", "end_at", "hours", "players", "player_list", "subtotal", "discount", "total",
                  "price_breakdown", "status", "status_label", "payment_status", "payment_method", "amount_paid", "source", "notes",
                  "admin_note", "approved_at", "checked_in_at", "points_awarded", "points_redeemed", "created_at"]

    def get_item_image(self, obj):
        item = obj.item
        return file_url(item.image_id) if item else None


class BookingRequestSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["game", "event", "combo", "space"])
    item_id = serializers.CharField(max_length=64)
    date = serializers.DateField(required=False)
    time = serializers.TimeField(required=False, input_formats=["%H:%M", "%H:%M:%S"])
    hours = serializers.DecimalField(required=False, default=1, min_value=Decimal("0.5"), max_value=12, max_digits=4, decimal_places=1)
    players = serializers.IntegerField(min_value=1, max_value=100)
    player_list = PlayerSerializer(many=True, required=False)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=500)
    use_points = serializers.BooleanField(required=False, default=False)
    # Staff only (ignored for customers): book before opening or past closing time.
    outside_hours = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        if attrs["kind"] != "event" and not attrs.get("date"):
            raise serializers.ValidationError({"date": "Pick a date."})
        return attrs


class LoyaltySerializer(PublicId, serializers.ModelSerializer):
    user = UserMiniSerializer(read_only=True)
    booking = serializers.SlugRelatedField(slug_field="code", read_only=True)
    created_by_name = serializers.CharField(source="created_by.full_name", default=None, read_only=True)

    class Meta:
        model = m.LoyaltyTransaction
        fields = ["id", "user", "points", "reason", "booking", "created_by_name", "created_at"]


class VisitorSerializer(serializers.ModelSerializer):
    """Admin view of a visitor: device, IP, pages and the best email we know (account, shared Google email, WhatsApp)."""

    id = serializers.CharField(source="visitor_id", read_only=True)
    user = UserMiniSerializer(read_only=True)
    email = serializers.SerializerMethodField()
    email_source = serializers.SerializerMethodField()
    online = serializers.SerializerMethodField()
    leads = serializers.SerializerMethodField()

    class Meta:
        model = m.Visitor
        fields = ["id", "visitor_id", "user", "email", "email_source", "ip", "user_agent", "device_type", "device", "os", "browser",
                  "screen", "language", "timezone", "browser_email", "visits", "page_views", "first_path", "last_path", "referrer",
                  "online", "leads", "created_at", "updated_at"]

    def get_email(self, v):
        from hub.services.visits import email_of

        return email_of(v)

    def get_email_source(self, v):
        if v.user_id and v.user and v.user.email:
            return "account"
        if v.browser_email:
            return "google"
        return "whatsapp" if any(x.email for x in getattr(v, "_prefetched_leads", [])) else None

    def get_online(self, v):
        from hub.services.visits import ONLINE_WINDOW

        return bool(v.updated_at and timezone.now() - v.updated_at <= ONLINE_WINDOW)

    def get_leads(self, v):
        return [{"item": x.item_title, "date": x.date, "phone": x.phone, "created_at": x.created_at} for x in getattr(v, "_prefetched_leads", [])[:5]]


class GuestLeadSerializer(PublicId, serializers.ModelSerializer):
    booking = serializers.SlugRelatedField(slug_field="code", read_only=True)
    handled_by = serializers.CharField(source="handled_by.full_name", default=None, read_only=True)
    stage = serializers.CharField(read_only=True)
    ref = serializers.SerializerMethodField()
    contact_email = serializers.CharField(read_only=True)
    account = serializers.SerializerMethodField()
    replies = serializers.SerializerMethodField()

    class Meta:
        model = m.GuestLead
        exclude = ["uid", "visitor", "user"]

    def get_replies(self, x):
        from hub.services.leads import replies

        return replies(x)

    def get_ref(self, x):
        return f"L{x.id}"

    def get_account(self, x):
        u = x.user
        return {"id": str(u.id), "full_name": u.full_name, "email": u.email, "phone": u.phone} if u else None


class ActivityLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.ActivityLog
        fields = ["id", "created_at", "actor", "actor_label", "action", "category", "target", "meta", "ip", "user_agent", "level"]


class ErrorReportSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()
    resolved_by = serializers.SerializerMethodField()

    class Meta:
        model = m.ErrorReport
        fields = ["id", "created_at", "last_seen_at", "source", "occurrences", "path", "method", "status", "exc_type", "message",
                  "user", "user_agent", "release", "resolved", "resolved_at", "resolved_by"]

    def get_user(self, o):
        return {"id": str(o.user_id), "name": o.user.full_name, "role": o.user.role} if o.user_id and o.user else None

    def get_resolved_by(self, o):
        return o.resolved_by.full_name if o.resolved_by_id and o.resolved_by else ""


class ErrorReportDetailSerializer(ErrorReportSerializer):
    class Meta(ErrorReportSerializer.Meta):
        fields = ErrorReportSerializer.Meta.fields + ["traceback"]


class FinanceSerializer(PublicId, AuditMixin, serializers.ModelSerializer):
    class Meta:
        model = m.FinanceEntry
        fields = ["id", "date", "kind", "category", "title", "amount", "note", "created_at", "updated_at"]

    def validate_category(self, v):
        """Typed categories: tidy spaces, and reuse the existing spelling ("rent" → "Rent") so one category stays one."""
        v = " ".join((v or "").split())[:60]
        if not v:
            return v
        same = m.FinanceEntry.objects.filter(category__iexact=v).values_list("category", flat=True).first()
        return same or v[:1].upper() + v[1:]


class BackupRecordSerializer(PublicId, serializers.ModelSerializer):
    has_file = serializers.SerializerMethodField()

    def get_has_file(self, obj):
        return bool(obj.file_id)

    created_by_name = serializers.CharField(source="created_by.full_name", default=None, read_only=True)

    class Meta:
        model = m.BackupRecord
        fields = ["id", "kind", "period", "file_name", "size", "status", "detail", "created_by_name", "created_at", "has_file"]


class FeedbackSerializer(PublicId, serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.full_name", default=None, read_only=True)

    class Meta:
        model = m.Feedback
        fields = ["id", "user", "user_name", "name", "contact", "rating", "message", "sent_to_google", "status",
                  "published", "admin_note", "created_at"]
        read_only_fields = ["id", "user", "user_name", "sent_to_google", "created_at"]


# ─────────────────────────── posters & invitations ───────────────────────────
CTA_DEFAULT_LABEL = {"book": "Book now", "whatsapp": "RSVP on WhatsApp", "link": "Learn more"}


def poster_cta(p):
    """The public page's button: label + where it goes (None when the poster has no button)."""
    from hub.services.phone import whatsapp_link
    from hub.services.posters import public_url

    if p.cta_kind == "none":
        return None
    label = p.cta_label or CTA_DEFAULT_LABEL.get(p.cta_kind, "Open")
    if p.cta_kind == "book":
        href = p.cta_url or "/games"
    elif p.cta_kind == "whatsapp":
        href = whatsapp_link(f"Hi DQD Gaming Hub! I'd like to RSVP for \"{p.title or p.name}\".\n{public_url(p)}")
    else:
        href = p.cta_url
    return {"kind": p.cta_kind, "label": label, "href": href} if href else None


class PosterSerializer(PublicId, serializers.ModelSerializer):
    """Admin view of a poster (the scene is only included on the detail endpoint)."""

    thumbnail_url = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    public_url = serializers.SerializerMethodField()
    share_url = serializers.SerializerMethodField()
    has_unpublished_changes = serializers.SerializerMethodField()
    created_by_name = serializers.CharField(source="created_by.full_name", default=None, read_only=True)
    updated_by_name = serializers.CharField(source="updated_by.full_name", default=None, read_only=True)

    class Meta:
        model = m.Poster
        fields = ["id", "slug", "name", "width", "height", "status", "title", "description", "cta_kind", "cta_label", "cta_url",
                  "thumbnail_url", "image_url", "public_url", "share_url", "published_at", "views", "has_unpublished_changes",
                  "created_by_name", "updated_by_name", "created_at", "updated_at"]

    def get_thumbnail_url(self, p):
        return file_url(p.thumbnail) if p.thumbnail_id else (file_url(p.preview) if p.preview_id else None)

    def get_image_url(self, p):
        return file_url(p.image) if p.image_id else None

    def get_public_url(self, p):
        return f"{settings.FRONTEND_URL}/p/{p.slug}"

    def get_share_url(self, p):
        return f"{settings.FRONTEND_URL}/share/p/{p.slug}"

    def get_has_unpublished_changes(self, p):
        if p.status != "published" or not p.published_at:
            return False
        return (p.updated_at - p.published_at).total_seconds() > 2


class PosterDetailSerializer(PosterSerializer):
    class Meta(PosterSerializer.Meta):
        fields = PosterSerializer.Meta.fields + ["scene"]


class PublicPosterSerializer(serializers.ModelSerializer):
    """What /p/<slug> shows. No scene, no staff names."""

    image_url = serializers.SerializerMethodField()
    preview_url = serializers.SerializerMethodField()
    png_url = serializers.SerializerMethodField()
    pdf_url = serializers.SerializerMethodField()
    public_url = serializers.SerializerMethodField()
    share_url = serializers.SerializerMethodField()
    cta = serializers.SerializerMethodField()

    class Meta:
        model = m.Poster
        fields = ["slug", "title", "description", "width", "height", "image_url", "preview_url", "png_url", "pdf_url",
                  "public_url", "share_url", "cta", "published_at"]

    def get_image_url(self, p):
        return file_url(p.image)

    def get_preview_url(self, p):
        return file_url(p.preview) if p.preview_id else file_url(p.image)

    def get_png_url(self, p):
        return f"{settings.API_PUBLIC_URL}/api/posters/{p.slug}.png"

    def get_pdf_url(self, p):
        return f"{settings.API_PUBLIC_URL}/api/posters/{p.slug}.pdf"

    def get_public_url(self, p):
        return f"{settings.FRONTEND_URL}/p/{p.slug}"

    def get_share_url(self, p):
        return f"{settings.FRONTEND_URL}/share/p/{p.slug}"

    def get_cta(self, p):
        return poster_cta(p)
