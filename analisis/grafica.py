"""Grafica la primera prueba: LM35 y DHT11 en el mismo lugar.

Uso: python analisis/grafica.py
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
FONDO, TEXTO, LINEA = "#0f3a37", "#e4f1ee", "#2c5f5a"
SENSORES = {"temp_lm35": ("LM35", "#21aa97"), "temp_dht": ("DHT11", "#d08a3a")}

datos = pd.read_csv(RAIZ / "web/datos/version-1.csv", parse_dates=["fecha"])
segundos = (datos["fecha"] - datos["fecha"].iloc[0]).dt.total_seconds()
datos["minuto"] = segundos / 60
# Más de 10 segundos sin lecturas es una pausa: ahí la línea se corta
datos["tramo"] = (segundos.diff() > 10).cumsum()

print(datos[list(SENSORES) + ["humedad"]].agg(["count", "mean", "min", "max"]).round(2))
print("Diferencia media LM35 - DHT11:", round((datos["temp_lm35"] - datos["temp_dht"]).mean(), 2), "°C")
print("Pausas de más de 10 s:", datos["tramo"].max())

fig, ax = plt.subplots(figsize=(9, 4.6), dpi=160, facecolor=FONDO, layout="constrained")
ax.set_facecolor(FONDO)
for columna, (nombre, color) in SENSORES.items():
    for _, tramo in datos.groupby("tramo"):
        ax.plot(tramo["minuto"], tramo[columna], color=color, lw=2, marker="o", ms=4)
    ultimo = datos.iloc[-1]
    ax.annotate(nombre, (ultimo["minuto"], ultimo[columna]), xytext=(10, 0), textcoords="offset points", va="center", color=TEXTO)
ax.set_title("Temperatura (°C), 28 de abril de 2026", loc="left", color=TEXTO)
ax.set_xlabel("Minutos", color=TEXTO)
ax.set_xlim(-0.1, 5.6)
ax.grid(axis="y", color=LINEA, lw=1)
ax.tick_params(colors=TEXTO, length=0)
ax.spines[:].set_visible(False)
fig.savefig(RAIZ / "docs/primera-prueba.png", facecolor=FONDO)
