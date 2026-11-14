"""
Test rápido del motor con los datos de ejemplo del contrato.
Ejecutar: python test_motor.py
"""

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from motor.engine import run_motor

ejemplo = json.loads(
    (pathlib.Path(__file__).parent / "contrato" / "ejemplo.json").read_text(encoding="utf-8")
)

resultado = run_motor(ejemplo["parcela"], ejemplo["suelo"], ejemplo["clima"])

print("=" * 60)
print("RANKING")
print("=" * 60)
for item in resultado["ranking"]:
    credito_n   = item["credito_n_kg_ha"]
    precio_n    = ejemplo["economia"]["precio_n"]["valor_eur_kg_n"]
    valor_total = round(item["valor_base_eur_ha_3c"] + credito_n * precio_n, 1)
    print(
        f"  {item['puesto']}. {item['nombre']:<20} "
        f"base={item['valor_base_eur_ha_3c']:>6} €/ha  "
        f"total con N={valor_total:>6} €/ha  "
        f"buenos 15a={item['anios_buenos_15']}/15"
    )
    print(f"     Riesgo: {item['riesgo_principal']}")
    for m in item["motivos"]:
        print(f"       · {m}")
    print()

print("=" * 60)
print("DESCARTADAS")
print("=" * 60)
for d in resultado["descartadas"]:
    print(f"  {d['nombre']}: {d['motivo']}")

print()
print("=" * 60)
print("ROTACIÓN ACTUAL (referencia)")
print("=" * 60)
ra = resultado["rotacion_actual"]
print(f"  {' -> '.join(ra['cultivos'])}  |  {ra['valor_eur_ha_3c']} EUR/ha  |  buenos 15a={ra['anios_buenos_15']}/15")
