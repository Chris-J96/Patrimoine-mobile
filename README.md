# Patrimoine sur téléphone

Appli autonome, publiée par GitHub Pages. Tes données perso restent dans le téléphone.
Ce dépôt ne contient que le code et des données de marché publiques (`marche.json`, recalculé toutes les 30 min).

- `marche.py` : cours, historiques, indicateur crypto (toutes les 4 h) et bilan (chaque jour)
- `analyse.py` : analyse poussée des 10 grosses cryptos (`reperes.json` : résultats historiques)
- `src/3d` : scène 3D ; `avis.py` : notifications (secret `NTFY_TOPIC`)
- `liste.json` : actifs suivis par la mise à jour automatique
- `build.py` : construit `site/` à partir de l'appli du Mac
