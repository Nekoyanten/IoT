from datetime import time, timedelta

from django.db import models
from django.utils import timezone


class Lectura(models.Model):
    fecha = models.DateTimeField(db_index=True)
    temperatura = models.FloatField()
    humedad = models.FloatField()
    calor = models.BooleanField(default=False)
    simulada = models.BooleanField(default=False)

    class Meta:
        ordering = ["fecha", "id"]


class Captura(models.Model):
    """Qué lecturas guardar y la última que llegó. Hay una sola fila."""

    DETENIDA, TIEMPO_REAL, PROGRAMADA = "detenida", "tiempo_real", "programada"
    MODOS = [(DETENIDA, "Detenida"), (TIEMPO_REAL, "Tiempo real"), (PROGRAMADA, "Programada")]

    modo = models.CharField(max_length=12, choices=MODOS, default=TIEMPO_REAL)
    desde = models.DateField(null=True)
    hasta = models.DateField(null=True)
    dias = models.CharField(max_length=7, default="0123456")  # 0 = lunes
    hora_inicio = models.TimeField(default=time(0, 0))
    hora_fin = models.TimeField(default=time(23, 59))
    intervalo = models.PositiveIntegerField(default=600)  # segundos

    ultimo_id = models.BigIntegerField(default=0)  # última lectura revisada en Supabase
    ultima_senal = models.DateTimeField(null=True)
    ultima_guardada = models.DateTimeField(null=True)
    temperatura = models.FloatField(null=True)
    humedad = models.FloatField(null=True)
    calor = models.BooleanField(default=False)
    simulada = models.BooleanField(default=False)

    @classmethod
    def actual(cls):
        return cls.objects.get_or_create(pk=1)[0]

    def toca_guardar(self, ahora):
        if self.modo == self.DETENIDA:
            return False
        if self.modo == self.TIEMPO_REAL:
            return True
        local = timezone.localtime(ahora)
        dentro = (
            (self.desde is None or local.date() >= self.desde)
            and (self.hasta is None or local.date() <= self.hasta)
            and str(local.weekday()) in self.dias
            and self.hora_inicio <= local.time().replace(second=0, microsecond=0) <= self.hora_fin
        )
        if not dentro:
            return False
        # Un margen de 2 s: el ESP32 no envía exactamente cada 10 s
        espera = timedelta(seconds=self.intervalo - 2)
        return self.ultima_guardada is None or ahora - self.ultima_guardada >= espera
