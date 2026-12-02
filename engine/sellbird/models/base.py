# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Base des modèles lus en base.

Décision Q8 (01/12/2026) : les références absentes sont NULL en base (Postgres et SQLite),
pour permettre les clés étrangères. Le code du moteur attend des chaînes vides : un NULL lu
dans un champ texte est donc ramené à sa valeur par défaut (``''`` en général).
"""

from typing import Any

from pydantic import BaseModel, model_validator


class ModeleNRH(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def _null_vers_defaut(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        for nom, champ in cls.model_fields.items():
            if nom in data and data[nom] is None and champ.annotation is str:
                defaut = champ.get_default(call_default_factory=True)
                data[nom] = defaut if isinstance(defaut, str) else ""
        return data
