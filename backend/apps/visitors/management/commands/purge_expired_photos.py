"""Management command to purge visitor photos exceeding PHOTO_RETENTION_DAYS."""

from django.core.management.base import BaseCommand

from apps.visitors.photo_services import purge_expired_visitor_photos


class Command(BaseCommand):
    help = "Delete consented visitor photos that have exceeded the configured retention period."

    def handle(self, *args, **options):
        purged_count = purge_expired_visitor_photos()
        self.stdout.write(
            self.style.SUCCESS(f"Purged {purged_count} expired visitor photo(s).")
        )
