import os
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.business.setup import issue_activation


class Command(BaseCommand):
    help = "Issue or replace the single-use installation code, valid for 30 minutes."

    def add_arguments(self, parser):
        parser.add_argument("--output", type=Path, required=True)

    @transaction.atomic
    def handle(self, output, **options):
        try:
            token = issue_activation()
            with open(output, "x", opener=lambda path, flags: os.open(path, flags, 0o600)) as file:
                file.write(token + "\n")
        except (OSError, ValueError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write("Activation code saved. Keep the file private and remove it after use.")
