# Créé par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Fonctions « Reporter » de l'inventaire de fusion : laissées dans le dépôt,
désactivées, leurs tests marqués « ignorés pour l'instant » (PROMPT_MAITRE § 4.3).

- ``precleared`` : vérification juridique par destinataire (inventaire n° 25) ;
- ``mentions`` et ``social`` : mentions de marque et publications (n° 36) ;
- ``mcp`` : assistant Claude par MCP, qui dépend du tableau de bord (n° 38,
  décision Q2 du 30/11/2026), y compris l'installation chez les agents
  (``sellbird mcp``, ``sellbird connect``).

Réactiver une fonction demande une décision écrite de Florian.
"""

REPORTED = {"precleared": 25, "mentions": 36, "social": 36, "mcp": 38}


def message(name: str) -> str:
    """Pourquoi la fonction ``name`` ne tourne pas."""
    return (f"'{name}' is postponed in NOWEL RH (fusion inventory no. {REPORTED[name]}): "
            "kept in the code, disabled until Florian decides otherwise.")
