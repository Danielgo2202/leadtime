"""Etiquetas legibles (es/en) para categorías y fechas."""
from __future__ import annotations

from datetime import date

from app.schemas import Category

CATEGORY_ES: dict[Category, str] = {
    Category.large_power_transformer: "transformadores de potencia (subestación HV)",
    Category.mv_transformer: "transformadores MV/LV (unit substation)",
    Category.mv_switchgear: "switchgear de media tensión",
    Category.lv_switchgear: "switchgear/switchboards de baja tensión",
    Category.generator: "generadores diésel",
    Category.ups: "UPS",
    Category.cdu: "CDUs (coolant distribution units)",
    Category.chiller: "chillers",
    Category.busway: "busway",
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
