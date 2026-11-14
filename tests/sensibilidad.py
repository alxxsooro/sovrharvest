"""
Análisis de sensibilidad del motor (solo lectura: no modifica engine.py).

Mueve cada parámetro estimado un -25 % y un +25 %, de uno en uno, y mide cuánto
cambia el ranking de leguminosas en varias parcelas tipo. Sirve para decidir qué
estimaciones merece la pena sustentar con fuente.

Escenarios: el clima real de datos/salida/47-136-0-0-2-12-2 (NASA POWER, SoilGrids)
y variantes: primavera seca, primavera húmeda, más heladas tardías, mayos calurosos y
suelos calizo, arcilloso, ácido y con pendiente.

Uso (desde la carpeta sovrharvest):  python tests/sensibilidad.py [--paso 0.25]
"""

from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

from motor import engine as E                       # noqa: E402
from motor.adaptador import desde_recogida          # noqa: E402

REAL = RAIZ / "datos" / "salida" / "47-136-0-0-2-12-2" / "resultado.json"

# Parámetros de cada leguminosa que se mueven. Los umbrales de pH son filtros duros con
# fuente (Univ. de León) y no se tocan.
CLAVES_LEG = [
    "lluvia_prim_min_mm", "lluvia_prim_max_mm", "calor_mayo_dias_max", "heladas_tardias_max",
    "lluvia_otono_min_mm", "heladas_invierno_max",
    "pen_sequia", "pen_calor", "pen_helada", "pen_humedad", "pen_nascencia", "pen_helada_invierno",
    "rendimiento_kg_ha", "precio_eur_t", "coste_directo_eur_ha",
    "sens_lluvia", "factor_max", "credito_n_kg_ha", "mejora_suelo_bonus",
]

# Los que SÍ tienen fuente en engine.py (rendimientos ESYRCE/UPM, lonjas, costes del MAPA)
CON_FUENTE = {
    ("guisante", "rendimiento_kg_ha"), ("guisante", "precio_eur_t"),
    ("lenteja", "rendimiento_kg_ha"), ("lenteja", "precio_eur_t"),
    ("garbanzo", "rendimiento_kg_ha"), ("garbanzo", "precio_eur_t"), ("garbanzo", "coste_directo_eur_ha"),
    ("yeros", "rendimiento_kg_ha"), ("yeros", "precio_eur_t"),
    ("veza_avena", "precio_eur_t"),
}

# Constantes del módulo que afectan a todas las leguminosas por igual
CONSTANTES = [
    "_PEN_DRENAJE_MALO", "_PEN_CALIZA", "_PESO_RECIENTE", "_LLUVIA_REF_MM",
    "_AGUA_UTIL_PASO", "_AGUA_UTIL_REF", "_PRECIO_N_DEFECTO_EUR_KG",
]


def escenarios() -> list[tuple[str, dict, dict, dict]]:
    """(nombre, parcela, suelo, clima)."""
    fuentes = json.loads(REAL.read_text(encoding="utf-8"))["fuentes"]
    d = desde_recogida(fuentes)
    if not d["clima"] or not d["suelo"]:
        sys.exit("El resultado real no tiene clima y suelo completos.")
    clima0, suelo0 = d["clima"], d["suelo"]
    parcela0 = {"rotacion_actual": ["trigo", "cebada", "trigo"], "riego": "secano", "prioridad": "ganar"}

    def clima_con(**cambios):
        c = copy.deepcopy(clima0)
        for k, f in cambios.items():
            c[k] = [None if x is None else f(x) for x in c[k]]
        return c

    def suelo_con(**cambios):
        s = copy.deepcopy(suelo0)
        s.update(cambios)
        return s

    return [
        ("real", parcela0, suelo0, clima0),
        ("primavera seca (x0,7)", parcela0, suelo0, clima_con(lluvia_primavera_mm=lambda x: x * 0.7)),
        ("primavera húmeda (x1,3)", parcela0, suelo0, clima_con(lluvia_primavera_mm=lambda x: x * 1.3)),
        ("heladas tardías +5", parcela0, suelo0, clima_con(heladas_tardias=lambda x: x + 5)),
        ("mayos calurosos +3", parcela0, suelo0, clima_con(dias_calor_mayo_30=lambda x: x + 3)),
        ("suelo calizo", parcela0, suelo_con(ph=8.0, calizo=True), clima0),
        ("suelo arcilloso", parcela0, suelo_con(arcilla_pct=45.0, arena_pct=20.0, limo_pct=35.0,
                                                 textura="arcillosa"), clima0),
        ("suelo ácido", parcela0, suelo_con(ph=5.8, calizo=False), clima0),
        ("pendiente 12 %", {**parcela0, "pendiente_media_pct": 12.0}, suelo0, clima0),
    ]


def ranking(esc) -> list[str]:
    _, p, s, c = esc
    return [r["cultivo"] for r in E.run_motor(copy.deepcopy(p), copy.deepcopy(s), copy.deepcopy(c))["ranking"]]


def distancia(a: list[str], b: list[str]) -> int:
    """Suma de cuántos puestos se mueve cada cultivo (solo los que están en ambos)."""
    comunes = [x for x in a if x in b]
    return sum(abs(a.index(x) - b.index(x)) for x in comunes) + abs(len(a) - len(b))


def evaluar(escs, base: list[list[str]]) -> tuple[int, int, float]:
    """(escenarios donde cambia el primero, escenarios donde cambia el orden, desplazamiento medio)."""
    top = orden = 0
    desp = 0
    for esc, b in zip(escs, base):
        r = ranking(esc)
        top += r[:1] != b[:1]
        orden += r != b
        desp += distancia(r, b)
    return top, orden, desp / len(escs)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--paso", type=float, default=0.25)
    paso = ap.parse_args().paso

    escs = escenarios()
    base = [ranking(e) for e in escs]
    print("Ranking base por escenario:")
    for e, b in zip(escs, base):
        print(f"  {e[0]:<26} {' > '.join(b)}")
    print()

    filas = []

    def probar(nombre, fuente, aplicar, restaurar):
        top = orden = 0
        desp = 0.0
        n = 0
        for signo in (-1, 1):
            aplicar(1 + signo * paso)
            try:
                t, o, d = evaluar(escs, base)
            finally:
                restaurar()
            top += t; orden += o; desp += d; n += 1
        filas.append((nombre, fuente, top, orden, desp / n))

    for clave, leg in E.LEGUMINOSAS.items():
        for k in CLAVES_LEG:
            v0 = leg.get(k)
            if not isinstance(v0, (int, float)) or v0 == 0:
                continue

            def aplicar(f, leg=leg, k=k, v0=v0):
                leg[k] = v0 * f

            def restaurar(leg=leg, k=k, v0=v0):
                leg[k] = v0

            probar(f"{clave}.{k}", (clave, k) in CON_FUENTE, aplicar, restaurar)

    for nombre in CONSTANTES:
        v0 = getattr(E, nombre)

        def aplicar(f, nombre=nombre, v0=v0):
            setattr(E, nombre, v0 * f)

        def restaurar(nombre=nombre, v0=v0):
            setattr(E, nombre, v0)

        probar(nombre, False, aplicar, restaurar)

    filas.sort(key=lambda f: (-f[2], -f[3], -f[4]))
    total = 2 * len(escs)
    print(f"Cada parámetro se mueve -{paso:.0%} y +{paso:.0%}; {len(escs)} escenarios ({total} pruebas).")
    print("top1 = pruebas en las que cambia la leguminosa nº 1; orden = pruebas en las que cambia el orden;")
    print("desp = puestos que se mueven de media por escenario.\n")
    print(f"{'parámetro':<40}{'fuente':<8}{'top1':>6}{'orden':>7}{'desp':>7}")
    for nombre, fuente, top, orden, desp in filas:
        if orden == 0:
            continue
        print(f"{nombre:<40}{'sí' if fuente else 'NO':<8}{top:>6}{orden:>7}{desp:>7.2f}")
    sin_efecto = [f[0] for f in filas if f[3] == 0]
    print(f"\nSin efecto en el orden ({len(sin_efecto)}): {', '.join(sin_efecto)}")


if __name__ == "__main__":
    main()
