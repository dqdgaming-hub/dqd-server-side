from django.urls import include, path
from rest_framework.routers import DefaultRouter

from hub.views import admin, auth, health, mailbox, member, posters, public

router = DefaultRouter(trailing_slash=False)
router.include_root_view = False  # no public index of admin endpoints at /api/admin/
router.register("games", admin.GameViewSet, basename="admin-games")
router.register("screens", admin.ScreenViewSet, basename="admin-screens")
router.register("events", admin.EventViewSet, basename="admin-events")
router.register("combos", admin.ComboViewSet, basename="admin-combos")
router.register("happy-hours", admin.HappyHourViewSet, basename="admin-happy-hours")
router.register("menu", admin.MenuItemViewSet, basename="admin-menu")
router.register("customers", admin.CustomerViewSet, basename="admin-customers")
router.register("staff", admin.StaffViewSet, basename="admin-staff")
router.register("finance", admin.FinanceViewSet, basename="admin-finance")

# Rate limits on sensitive public endpoints.
for view, scope in [(auth.login, "auth"), (auth.login_verify, "auth"), (auth.google_login, "auth"), (auth.signup_start, "otp"),
                    (auth.signup_verify, "auth"), (auth.otp_resend, "otp"), (auth.forgot_password, "otp"),
                    (auth.reset_password, "auth"), (public.guest_lead, "lead"), (member.my_bookings, "booking"),
                    (public.quote_view, "booking"), (public.feedback, "lead"),
                    (auth.email_change_start, "otp"), (auth.email_change_verify, "auth"),
                    (auth.refresh, "refresh"), (public.track_visit, "track"), (public.track_view, "track"), (public.track_error, "crash"),
                    (public.reviews_qr_pdf_download, "pdf"), (member.ticket, "pdf"), (member.ticket_share, "share")]:
    view.cls.throttle_scope = scope

urlpatterns = [
    # health
    path("health", health.live),
    path("health/ready", health.ready),
    # public
    path("home", public.home),
    path("site", public.site),
    path("categories", public.categories),
    path("catalog/<str:kind>", public.catalog_list),
    path("catalog/<str:kind>/<uuid:pk>", public.catalog_item),
    path("slots", public.slots),
    path("quote", public.quote_view),
    path("track/visit", public.track_visit),
    path("track/error", public.track_error),
    path("track/view", public.track_view),
    path("stats", public.stats),
    path("track/guest-booking", public.guest_lead),
    path("files/<uuid:pk>", public.serve_file),
    path("files/<uuid:pk>/<slug:variant>", public.serve_file),
    path("season", public.season),
    path("feedback", public.feedback),
    path("menu", public.menu),
    path("reviews", public.reviews),
    path("reviews/qr", public.reviews_qr),
    path("reviews/qr.pdf", public.reviews_qr_pdf_download),
    path("live", public.live),
    path("posters/<slug:slug>", posters.public_poster),
    path("posters/<slug:slug>.png", posters.public_poster_png),
    path("posters/<slug:slug>.pdf", posters.public_poster_pdf),
    # auth
    path("auth/login", auth.login),
    path("auth/login/verify", auth.login_verify),
    path("auth/google", auth.google_login),
    path("auth/signup", auth.signup_start),
    path("auth/signup/verify", auth.signup_verify),
    path("auth/otp/resend", auth.otp_resend),
    path("auth/forgot", auth.forgot_password),
    path("auth/reset", auth.reset_password),
    path("auth/refresh", auth.refresh),
    path("auth/logout", auth.logout),
    path("auth/me", auth.me),
    path("auth/me/avatar", auth.avatar),
    path("auth/me/password", auth.change_password),
    path("auth/me/email", auth.email_change_start),
    path("auth/me/email/verify", auth.email_change_verify),
    # member
    path("me/bookings", member.my_bookings),
    path("me/bookings/<str:code>/cancel", member.cancel_booking),
    path("me/loyalty", member.my_loyalty),
    path("me/notifications", member.my_notifications),
    path("me/notifications/read", member.read_notifications),
    path("me/notifications/<uuid:pk>/attachment", member.notification_attachment),
    path("tickets/share/<str:token>", member.ticket_share),
    path("tickets/<str:code>.pdf", member.ticket),
    path("tickets/<str:code>/qr", member.ticket_qr),
    # admin
    path("admin/dashboard", admin.dashboard),
    path("admin/vitals", admin.vitals),
    path("admin/errors", admin.error_reports),
    path("admin/errors/<int:pk>", admin.error_report_detail),
    path("admin/view-counts", admin.view_counts),
    path("admin/categories", admin.categories),
    path("admin/permissions", admin.permission_catalog),
    path("admin/user-search", admin.user_search),
    path("admin/bookings", admin.bookings),
    path("admin/bookings/<str:code>", admin.booking_detail),
    path("admin/bookings/<str:code>/<str:op>", admin.booking_action),
    path("admin/scan", admin.scan),
    path("admin/loyalty", admin.loyalty),
    path("admin/loyalty/<uuid:pk>/whatsapp", admin.loyalty_whatsapp),
    path("admin/leads", admin.leads),
    path("admin/leads/<uuid:pk>", admin.lead_update),
    path("admin/leads/<uuid:pk>/contacted", admin.lead_contacted),
    path("admin/leads/<uuid:pk>/whatsapp", admin.lead_whatsapp),
    path("admin/leads/<uuid:pk>/confirm", admin.lead_confirm),
    path("admin/leads/<uuid:pk>/reject", admin.lead_reject),
    path("admin/feedback", admin.feedback_list),
    path("admin/feedback/<uuid:pk>", admin.feedback_update),
    path("admin/visitors", admin.visitors),
    path("admin/email-usage", admin.email_usage),
    path("admin/broadcasts", admin.broadcasts_view),
    path("admin/broadcasts/preview", admin.broadcast_preview),
    path("admin/broadcasts/<uuid:pk>/attachment", admin.broadcast_attachment),
    path("admin/broadcasts/<uuid:pk>/retry", admin.broadcast_retry),
    path("admin/season-greetings", admin.season_greetings_now),
    path("admin/season-greetings/counts", admin.season_greetings_counts),
    path("admin/season-dates/verify", admin.season_dates_verify),
    path("admin/logs", admin.logs),
    path("admin/finance-summary", admin.finance_summary),
    path("admin/backups", admin.backups),
    path("admin/backups/restore", admin.restore),
    path("admin/backups/<uuid:pk>/download", admin.backup_download),
    path("admin/backups/run-monthly", admin.run_monthly),
    path("admin/site-settings", admin.site_settings),
    path("admin/birthdays", admin.birthdays),
    path("admin/staff-birthdays", admin.staff_birthdays),
    path("admin/live", admin.live_admin),
    path("admin/online", admin.online_now),
    path("admin/firewall", admin.firewall_rules),
    path("admin/firewall/<uuid:pk>", admin.firewall_rule),
    path("admin/people/<uuid:pk>/profile", admin.person_detail),
    path("admin/live/<str:code>/<str:action>", admin.live_action),
    # admin → posters & invites
    path("admin/posters", posters.posters),
    path("admin/posters/<uuid:pk>", posters.poster_detail),
    path("admin/posters/<uuid:pk>/duplicate", posters.poster_duplicate),
    path("admin/posters/<uuid:pk>/assets", posters.poster_asset),
    path("admin/posters/<uuid:pk>/publish", posters.poster_publish),
    path("admin/posters/<uuid:pk>/unpublish", posters.poster_unpublish),
    # admin → mail (Resend Inboxes)
    path("admin/mail/inboxes", mailbox.inboxes),
    path("admin/mail/inboxes/<str:inbox_id>", mailbox.inbox_detail),
    path("admin/mail/inboxes/<str:inbox_id>/labels", mailbox.labels),
    path("admin/mail/inboxes/<str:inbox_id>/labels/<str:label_id>", mailbox.label_detail),
    path("admin/mail/inboxes/<str:inbox_id>/threads", mailbox.threads),
    path("admin/mail/inboxes/<str:inbox_id>/send", mailbox.compose),
    path("admin/mail/inboxes/<str:inbox_id>/threads/<str:thread_id>", mailbox.thread_detail),
    path("admin/mail/inboxes/<str:inbox_id>/threads/<str:thread_id>/emails/<str:email_id>/reply", mailbox.reply),
    path("admin/mail/inboxes/<str:inbox_id>/threads/<str:thread_id>/emails/<str:email_id>/forward", mailbox.forward),
    path("webhooks/resend", mailbox.resend_webhook),
    path("admin/", include(router.urls)),
]
