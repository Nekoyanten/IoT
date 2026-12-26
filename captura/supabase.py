"""Lecturas nuevas de Supabase, o inventadas para probar sin el ESP32."""
import math
import random
import time
from datetime import datetime

import requests
from django.conf import settings
from django.utils import timezone

PAGINA = 500


def interpretar(fila):
    """Devuelve los datos de una lectura, o None si está incompleta o fuera de rango."""
    temperatura, humedad = fila.get("temp_dht"), fila.get("humedad")
    if temperatura is None or humedad is None or not (-40 <= temperatura <= 80 and 0 <= humedad <= 100):
        return None
    return {
        "fecha": datetime.fromisoformat(fila["fecha"]),
        "temperatura": temperatura,
        "humedad": humedad,
        "calor": bool(fila.get("calent")),
    }


def pedir(despues_de):
    """Las siguientes lecturas, en orden. Como máximo una página."""
    respuesta = requests.get(
        f"{settings.SUPABASE_URL}/rest/v1/lecturas_dht11",
        headers={
            "apikey": settings.SUPABASE_KEY,
            "Authorization": f"Bearer {settings.SUPABASE_KEY}",
            "x-clave-dispositivo": settings.CLAVE_DISPOSITIVO or "",
        },
        params={"id": f"gt.{despues_de}", "order": "id.asc", "limit": PAGINA},
        timeout=8,
    )
    respuesta.raise_for_status()
    return respuesta.json()


def simular():
    grados = 22 + 3 * math.sin(time.time() / 600) + random.uniform(-0.1, 0.1)
    return {
        "id": 0, "fecha": timezone.now().isoformat(), "calent": False,
        "temp_dht": round(grados, 1), "humedad": round(62 - (grados - 20) * 3, 1),
    }
