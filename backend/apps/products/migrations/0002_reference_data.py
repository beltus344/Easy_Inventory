from django.db import migrations


def seed(apps, schema_editor):
    unit = apps.get_model("products", "Unit")
    prices = apps.get_model("products", "PriceList")
    for code, dimension, scale in (
        ("pcs", "count", 0),
        ("g", "mass", 0),
        ("kg", "mass", 3),
        ("ml", "volume", 0),
        ("l", "volume", 3),
    ):
        unit.objects.get_or_create(code=code, defaults={"dimension": dimension, "scale": scale})
    for code, purpose in (
        ("Retail", "retail"),
        ("Wholesale", "wholesale"),
        ("MRP", "mrp"),
        ("Purchase", "reference"),
    ):
        prices.objects.get_or_create(code=code, defaults={"purpose": purpose})


class Migration(migrations.Migration):
    dependencies = [("products", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
