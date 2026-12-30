#!/usr/bin/env python3
import os
import sys
from pathlib import Path

from django.core.management import execute_from_command_line
from dotenv import dotenv_values

if __name__ == "__main__":
    if "DJANGO_SETTINGS_MODULE" not in os.environ:
        local = dotenv_values(Path(__file__).with_name(".env"), interpolate=False)
        os.environ["DJANGO_SETTINGS_MODULE"] = (
            local.get("DJANGO_SETTINGS_MODULE") or "config.settings.production"
        )
    execute_from_command_line(sys.argv)
