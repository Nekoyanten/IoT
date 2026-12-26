import time

import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from captura.models import Captura, Lectura
from captura.supabase import PAGINA, interpretar, pedir, simular


@transaction.atomic
def procesar(filas, simulada=False):
    """Guarda las lecturas que caen en el horario elegido. Devuelve cuántas guardó."""
    captura, nuevas = Captura.actual(), []
    for fila in filas:
        if not simulada:
            captura.ultimo_id = fila["id"]
        datos = interpretar(fila)
        if datos is None:
            continue
        captura.ultima_senal, captura.simulada = datos["fecha"], simulada
        captura.temperatura, captura.humedad, captura.calor = datos["temperatura"], datos["humedad"], datos["calor"]
        if captura.toca_guardar(datos["fecha"]):
            nuevas.append(Lectura(**datos, simulada=simulada))
            captura.ultima_guardada = datos["fecha"]
    Lectura.objects.bulk_create(nuevas)
    # Solo estos campos: la página pudo cambiar el horario mientras tanto
    captura.save(update_fields=["ultimo_id", "ultima_senal", "ultima_guardada", "temperatura", "humedad", "calor", "simulada"])
    return len(nuevas)


class Command(BaseCommand):
    help = "Trae las lecturas del ESP32 desde Supabase y guarda las del horario elegido en la página."

    def add_arguments(self, parser):
        parser.add_argument("--simular", action="store_true", help="Prueba el sistema sin el ESP32.")

    def handle(self, *args, simular=False, **opciones):
        if not simular and not (settings.SUPABASE_URL and settings.SUPABASE_KEY):
            raise CommandError("Falta el archivo .env. Copia .env.example y pon tus datos, o usa --simular.")
        self.stdout.write("Leyendo. Ctrl+C para detener.")
        try:
            while True:
                if self.ronda(simular) < PAGINA:  # una página llena indica que hay más esperando
                    time.sleep(10)
        except KeyboardInterrupt:
            self.stdout.write("Lectura detenida.")

    def ronda(self, simulada):
        try:
            filas = [simular()] if simulada else pedir(Captura.actual().ultimo_id)
        except requests.RequestException as error:
            self.stdout.write(f"Sin conexión con Supabase, vuelvo a intentar: {error}")
            return 0
        if filas:
            self.stdout.write(f"{len(filas)} recibidas, {procesar(filas, simulada)} guardadas.")
        return len(filas)
