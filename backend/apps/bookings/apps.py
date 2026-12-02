from django.apps import AppConfig


class BookingsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.bookings'
    
    def ready(self):
        import apps.bookings.signals  # noqa
        # Payment reminders + expiring old unpaid bookings (only under gunicorn)
        from . import scheduler
        scheduler.start()
