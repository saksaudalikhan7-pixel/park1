"""
Run booking housekeeping once: payment reminder emails + expire unpaid
bookings whose time slot has passed.

    python manage.py run_booking_maintenance            # do it
    python manage.py run_booking_maintenance --dry-run  # only report
"""
from django.core.management.base import BaseCommand

from apps.bookings.maintenance import run_maintenance


class Command(BaseCommand):
    help = "Send payment reminders and expire unpaid bookings whose slot has passed"

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Report only, change nothing')

    def handle(self, *args, **options):
        result = run_maintenance(dry_run=options['dry_run'])
        self.stdout.write(str(result))
