import csv
import json

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from captura.models import Lectura


class Command(BaseCommand):
    help = "Pasa las lecturas reales a web/datos/lecturas.csv, para publicarlas."

    def handle(self, *args, **opciones):
        lecturas = Lectura.objects.filter(simulada=False)
        if not lecturas:
            self.stdout.write("No hay lecturas reales. El archivo no cambió.")
            return
        with open(settings.WEB_DIR / "datos" / "lecturas.csv", "w", newline="", encoding="utf-8") as archivo:
            tabla = csv.writer(archivo, lineterminator="\n")
            tabla.writerow(["fecha", "temperatura", "humedad", "calor"])
            for x in lecturas:
                fecha = timezone.localtime(x.fecha).strftime("%Y-%m-%d %H:%M:%S")
                tabla.writerow([fecha, x.temperatura, x.humedad, int(x.calor)])
        # La página pública mostrará el botón "Datos reales"
        config = {"modo": "publico", "datos": "datos/lecturas.csv"}
        (settings.WEB_DIR / "config.json").write_text(json.dumps(config) + "\n", encoding="utf-8")
        self.stdout.write(f"{len(lecturas)} lecturas exportadas.")
