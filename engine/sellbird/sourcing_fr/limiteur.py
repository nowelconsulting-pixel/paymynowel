# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Au plus N appels par seconde (7 par défaut : limite publique de l'API Recherche d'entreprises)."""

import asyncio
import time


class Limiteur:
    def __init__(self, par_seconde: int = 7, horloge=time.monotonic, dormir=asyncio.sleep):
        self.par_seconde = par_seconde
        self._horloge = horloge
        self._dormir = dormir
        self._appels: list[float] = []
        self._verrou = asyncio.Lock()

    async def attendre(self) -> None:
        async with self._verrou:
            while True:
                maintenant = self._horloge()
                self._appels = [t for t in self._appels if maintenant - t < 1.0]
                if len(self._appels) < self.par_seconde:
                    self._appels.append(maintenant)
                    return
                await self._dormir(1.0 - (maintenant - self._appels[0]) + 0.001)


LIMITEUR = Limiteur()
