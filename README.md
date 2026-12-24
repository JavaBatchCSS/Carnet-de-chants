# Carnet de chants

Application web (et installable sur téléphone) du carnet de chants : paroles, page originale, partitions, audio et histoire des chants.

## La référence

`Carnet chants version déf 2024.pdf` fait foi : numéros de page (page imprimée = page du PDF − 2), ordre, parties et découpage des paragraphes. L'accueil propose deux entrées : les chants (version interactive) et le carnet papier (`data/carnet/N.webp`, une image par page du PDF).

## Construire

```
node tools/build-app.js          # après toute modification de données
python3 tools/verifier-pdf.py    # les paroles affichées correspondent-elles au PDF ?
python3 -m http.server 8765      # essayer en local
node tools/tests/e2e.js          # essai de bout en bout (Playwright)
node tools/tests/lecteur.js      # lecteur : publicité, son coupé, piste refusée
node tools/tests/defilement.js   # défilement court et rapide
```

`data/carnet-data.js` et `sw.js` sont générés : ne pas les modifier à la main.

| Pour changer… | Fichier |
|---|---|
| une piste audio | `public/audio-map.js` (ou l'éditeur `audio-editor.html`) |
| une parole qui diffère du PDF | `data/corrections.json` |
| un chant ajouté hors carnet | `data/annexes.json` |
| l'histoire d'un chant (avec ses sources) | `data/histoires.json` |
| une partition | `data/partitions.json` + `data/partitions/*.abc` |
| l'interface | `index.html`, `assets/app.js`, `assets/style.css` |

## Règles

- **Chants annexes** : numérotés A1, A2… et marqués « Annexe » ; ils ne changent jamais la pagination du carnet.
- **Partitions** : uniquement recopiées d'une source vérifiable, pour des mélodies libres de droits. Jamais composées ni reconstituées de mémoire.
- **Histoires** : uniquement des faits sourcés.
- **Pistes audio** : celles listées dans `data/audio-a-confirmer.json` ont été choisies sur leur titre, sans écoute. Réglages → « Vérifier les pistes » permet de les contrôler et de copier un rapport.

La version Google Apps Script (`gas/`) garde son ancienne interface ; la construction ci-dessus ne fait que lire ses fichiers de paroles (`gas/Data*.html`).

Pistes de secours : `data/audio-secours.json`, jouées seulement si YouTube refuse la piste principale dans le pays de l'utilisateur. Les refus rencontrés à l'écoute sont notés dans « Réglages > Vérifier les pistes > Refusées ici ». Ne pas charger toutes les pistes à la suite : YouTube peut alors bloquer l'appareil.

Défilement : un geste court ou lent tourne une page, un geste vif en passe plusieurs (`flow` dans `assets/app.js`).
