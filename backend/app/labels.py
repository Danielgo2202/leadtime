"""Etiquetas legibles (es/en) para categorías y fechas."""
from __future__ import annotations

from datetime import date

from app.schemas import Category

CATEGORY_ES: dict[Category, str] = {
    Category.large_power_transformer: "transformadores principales de la subestación",
    Category.mv_transformer: "transformadores de distribución",
    Category.mv_switchgear: "tableros eléctricos de media tensión",
    Category.lv_switchgear: "tableros eléctricos de baja tensión",
    Category.generator: "generadores diésel de respaldo",
    Category.ups: "UPS (respaldo de energía con baterías)",
    Category.cdu: "unidades de distribución del líquido de enfriamiento (CDU)",
    Category.chiller: "chillers (enfriadoras de agua)",
    Category.busway: "ductos de barras hacia los racks (busway)",
}

CATEGORY_EN: dict[Category, str] = {
    Category.large_power_transformer: "Power Transformer",
    Category.mv_transformer: "MV Unit Substation Transformer",
    Category.mv_switchgear: "MV Switchgear Lineup",
    Category.lv_switchgear: "LV Switchboard",
    Category.generator: "Diesel Generator",
    Category.ups: "UPS System",
    Category.cdu: "Coolant Distribution Unit",
    Category.chiller: "Chiller",
    Category.busway: "Busway Run",
}

MONTHS_ES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]
MONTHS_EN = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]


def month_year_es(d: date) -> str:
    return f"{MONTHS_ES[d.month - 1]} de {d.year}"


def date_es(d: date) -> str:
    return f"{d.day} de {MONTHS_ES[d.month - 1]} de {d.year}"


def month_year_en(d: date) -> str:
    return f"{MONTHS_EN[d.month - 1]} {d.year}"


def date_en(d: date) -> str:
    return f"{MONTHS_EN[d.month - 1]} {d.day}, {d.year}"
