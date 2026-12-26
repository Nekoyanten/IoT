import json
from datetime import date, datetime, time, timedelta

from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods

from .models import Captura, Lectura

MAXIMO = 20000


def texto(fecha):
    return timezone.localtime(fecha).strftime("%Y-%m-%dT%H:%M:%S") if fecha else None


@require_GET
@ensure_csrf_cookie
def config(request):
    """En GitHub Pages este archivo dice "publico"; aquí hay servidor."""
    return JsonResponse({"modo": "local"})


@require_GET
def lecturas(request):
    """Lecturas entre dos fechas (?desde=2026-04-28&hasta=2026-04-30) o después de un id."""
    consulta = Lectura.objects.all()
    try:
        if "despues" in request.GET:
            consulta = consulta.filter(id__gt=int(request.GET["despues"]))
        if request.GET.get("desde"):
            consulta = consulta.filter(fecha__gte=_momento(request.GET["desde"]))
        if request.GET.get("hasta"):
            consulta = consulta.filter(fecha__lt=_momento(request.GET["hasta"]) + timedelta(days=1))
    except ValueError:
        return JsonResponse({"error": "Fecha o id no válidos."}, status=400)
    # Si hay demasiadas, se envían las más recientes
    filas = list(consulta.order_by("-fecha", "-id")[:MAXIMO])[::-1]
    return JsonResponse({
        "total": consulta.count(),
        "lecturas": [[x.id, texto(x.fecha), x.temperatura, x.humedad, x.calor, x.simulada] for x in filas],
    })


@require_http_methods(["GET", "POST"])
def captura(request):
    actual = Captura.actual()
    if request.method == "POST":
        try:
            _aplicar(actual, json.loads(request.body))
        except (ValueError, KeyError, TypeError, AttributeError) as error:
            mensaje = str(error) if isinstance(error, ErrorDeHorario) else "Revisa los datos del horario."
            return JsonResponse({"error": mensaje}, status=400)
        actual.save(update_fields=["modo", "desde", "hasta", "dias", "hora_inicio", "hora_fin", "intervalo"])
    senal = actual.ultima_senal
    return JsonResponse({
        "modo": actual.modo,
        "desde": actual.desde, "hasta": actual.hasta, "dias": actual.dias,
        "hora_inicio": actual.hora_inicio.strftime("%H:%M"), "hora_fin": actual.hora_fin.strftime("%H:%M"),
        "intervalo": actual.intervalo,
        "conectado": bool(senal and timezone.now() - senal < timedelta(seconds=40)),
        "ultima_senal": texto(senal),
        "lectura": None if senal is None else [actual.temperatura, actual.humedad, actual.calor],
        "simulada": actual.simulada,
    })


class ErrorDeHorario(ValueError):
    pass


def _momento(dia):
    return timezone.make_aware(datetime.combine(date.fromisoformat(dia), time.min))


def _aplicar(actual, datos):
    if datos["modo"] not in dict(Captura.MODOS):
        raise ValueError
    actual.modo = datos["modo"]
    if actual.modo != Captura.PROGRAMADA:
        return
    actual.desde, actual.hasta = date.fromisoformat(datos["desde"]), date.fromisoformat(datos["hasta"])
    actual.hora_inicio, actual.hora_fin = time.fromisoformat(datos["hora_inicio"]), time.fromisoformat(datos["hora_fin"])
    actual.dias = "".join(sorted(set(datos["dias"]) & set("0123456")))
    actual.intervalo = int(datos["intervalo"])
    if actual.hasta < actual.desde or actual.hora_fin < actual.hora_inicio:
        raise ErrorDeHorario("El final debe ser después del inicio.")
    if not actual.dias:
        raise ErrorDeHorario("Elige al menos un día.")
    if not 10 <= actual.intervalo <= 86400:
        raise ErrorDeHorario("El intervalo debe estar entre 10 segundos y 24 horas.")
