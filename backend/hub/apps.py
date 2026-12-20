from django.apps import AppConfig


class HubConfig(AppConfig):
    name = "hub"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self):
        from hub.services import live, pubcache

        pubcache.connect_signals()
        live.connect_signals()

        # Crash reports: every unhandled exception while serving a request (the response is a 500).
        from django.core.signals import got_request_exception

        from hub.services.crashes import on_request_exception

        got_request_exception.connect(on_request_exception, dispatch_uid="hub-crash-reports")
