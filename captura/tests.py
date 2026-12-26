import json
from datetime import date, datetime, time
from io import StringIO
from unittest.mock import patch

import requests
from django.test import TestCase
from django.utils import timezone

from .management.commands.capturar import Command, procesar
from .models import Captura, Lectura
from .supabase import interpretar


def momento(*partes):
    return timezone.make_aware(datetime(*partes))


def fila(id, fecha, temp=24.5, humedad=60.0):
    return {"id": id, "fecha": fecha.isoformat(), "temp_dht": temp, "humedad": humedad, "calent": False}


class Lecturas(TestCase):
    def test_descarta_las_incompletas_o_imposibles(self):
        ahora = timezone.now()
        self.assertEqual(interpretar(fila(1, ahora))["temperatura"], 24.5)
        for mala in [fila(1, ahora, None), fila(1, ahora, 24, None), fila(1, ahora, 300), fila(1, ahora, 24, 101)]:
            self.assertIsNone(interpretar(mala))

    def test_no_repite_lecturas(self):
        procesar([fila(7, timezone.now()), fila(8, timezone.now(), None)])
        self.assertEqual((Captura.actual().ultimo_id, Lectura.objects.count()), (8, 1))
        procesar([fila(0, timezone.now())], simulada=True)
        self.assertEqual(Captura.actual().ultimo_id, 8)

    @patch("captura.management.commands.capturar.pedir", side_effect=requests.ConnectionError("sin red"))
    def test_si_no_hay_internet_sigue(self, _):
        with StringIO() as salida:
            self.assertEqual(Command(stdout=salida).ronda(False), 0)


class Horario(TestCase):
    def setUp(self):
        self.captura = Captura.actual()
        self.captura.modo = Captura.PROGRAMADA
        self.captura.desde, self.captura.hasta = date(2026, 5, 4), date(2026, 5, 8)
        self.captura.dias = "02"  # lunes y miércoles
        self.captura.hora_inicio, self.captura.hora_fin = time(8), time(10)
        self.captura.intervalo = 60
        self.captura.save()

    def test_solo_guarda_en_los_dias_y_horas_elegidos(self):
        for cuando, esperado in [
            (momento(2026, 5, 4, 8, 0), True), (momento(2026, 5, 4, 10, 0, 30), True),
            (momento(2026, 5, 4, 7, 59), False), (momento(2026, 5, 4, 10, 1), False),
            (momento(2026, 5, 5, 9, 0), False), (momento(2026, 5, 6, 9, 0), True),
            (momento(2026, 5, 11, 9, 0), False),
        ]:
            self.assertEqual(self.captura.toca_guardar(cuando), esperado, cuando)

    def test_respeta_el_intervalo_pero_siempre_muestra_la_ultima_senal(self):
        guardadas = procesar([
            fila(1, momento(2026, 5, 4, 8, 0, 0)), fila(2, momento(2026, 5, 4, 8, 0, 30)),
            fila(3, momento(2026, 5, 4, 8, 0, 59)), fila(4, momento(2026, 5, 4, 8, 1, 10), 29.9),
        ])
        self.assertEqual(guardadas, 2)
        self.assertEqual(Captura.actual().temperatura, 29.9)

    def test_detenida_no_guarda(self):
        Captura.objects.update(modo=Captura.DETENIDA)
        self.assertEqual(procesar([fila(1, timezone.now())]), 0)
        self.assertEqual(Captura.actual().temperatura, 24.5)


class Api(TestCase):
    def test_filtra_por_dia(self):
        for dia in (4, 5, 6):
            Lectura.objects.create(fecha=momento(2026, 5, dia, 23, 30), temperatura=dia, humedad=1)
        datos = self.client.get("/api/lecturas?desde=2026-05-05&hasta=2026-05-05").json()
        self.assertEqual([x[2] for x in datos["lecturas"]], [5])
        self.assertEqual(datos["lecturas"][0][1], "2026-05-05T23:30:00")
        self.assertEqual(self.client.get("/api/lecturas?desde=ayer").status_code, 400)

    def test_guarda_el_horario_y_rechaza_los_invalidos(self):
        horario = {"modo": "programada", "desde": "2026-05-04", "hasta": "2026-05-08", "dias": "024",
                   "hora_inicio": "08:00", "hora_fin": "10:00", "intervalo": 300}
        enviar = lambda **cambios: self.client.post("/api/captura", json.dumps({**horario, **cambios}), "application/json")
        self.assertEqual(enviar().json()["dias"], "024")
        for malo in [{"dias": ""}, {"hasta": "2026-05-01"}, {"intervalo": 0}, {"modo": "otro"}, {"desde": None}]:
            self.assertEqual(enviar(**malo).status_code, 400, malo)
        self.assertEqual(Captura.actual().intervalo, 300)

    def test_sirve_la_pagina(self):
        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/config.json").json(), {"modo": "local"})
        self.assertIn(self.client.get("/../manage.py").status_code, (400, 404))
