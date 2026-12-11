from django.core.management.base import BaseCommand

from apps.notifications.services import dispatch_grace_period_warnings


class Command(BaseCommand):
    help = "Dispatch morning grace-period reminders to group members with unrecorded yesterday items."

    def handle(self, *args, **options):
        sent = dispatch_grace_period_warnings()
        self.stdout.write(self.style.SUCCESS(f"Dispatched {sent} grace-period notification(s)."))
