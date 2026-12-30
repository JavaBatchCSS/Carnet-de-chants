# Carnet de chants

Application web (et installable sur téléphone) du carnet de chants : paroles, page originale, partitions, audio et histoire des chants.

## La référence

`Carnet chants version déf 2024.pdf` fait foi : numéros de page (page imprimée = page du PDF − 2), ordre, parties et découpage des paragraphes. L'appli s'ouvre directement sur la liste des chants ; chaque chant se voit en « Partition » ou en « Carnet » (page imprimée), au choix à tout moment. C'est la même interface (`state.paper` dans `assets/app.js`) : dans le carnet papier, l'image de la page (`data/carnet/N.webp`, une par page du PDF) remplace le texte, et les pages sans chant (couverture, tables…) s'ajoutent à la liste.

## Construire

```
node tools/build-app.js          # après toute modification de données
python3 tools/verifier-pdf.py    # les paroles affichées correspondent-elles au PDF ?
python3 -m http.server 8765      # essayer en local
node tools/tests/e2e.js          # essai de bout en bout (Playwright)
node tools/tests/lecteur.js      # lecteur : publicité, son coupé, piste refusée
node tools/tests/defilement.js   # défilement au doigt et au clavier
```

`data/carnet-data.js` et `sw.js` sont générés : ne pas les modifier à la main.

| Pour changer… | Fichier |
|---|---|
| une piste audio | `public/audio-map.js` (ou l'éditeur `audio-editor.html`) |
| un enregistrement MP3 | déposer le fichier dans `data/audio/`, l'ajouter à `data/audio-mp3.json` (il passe avant YouTube) |
| les parties, une page qui réunit plusieurs chants | `data/structure.json` |
| une parole qui diffère du PDF | `data/corrections.json` |
| un chant ajouté hors carnet | `data/annexes.json` |
| l'histoire d'un chant (avec ses sources) | `data/histoires.json` |
| la fiche veillée (intensité 1 à 10, moment) | `data/veillee.json` |
| les accolades « } bis » du carnet | `data/accolades.json` |
| une partition | `data/partitions.json` + `data/partitions/` (mélodie `.abc` dans `file`, ou images d'une partition libre dans `images`) |
| un lien vers une partition protégée | `data/partitions-liens.json` |
| l'interface | `index.html`, `assets/app.js`, `assets/style.css` |

## Règles

- **Chants annexes** : rangés après une page du carnet (`"apres": 143`) et numérotés « 143 bis », « 143 ter », … « 143 decies », puis « 143 XI », « 143 XII »… Ils sont marqués « Annexe » et ne changent jamais la pagination. L'ordre du fichier donne le numéro : ajouter à la fin, ne pas réordonner.
- **MP3** : seulement des enregistrements que l'on a le droit de diffuser (le dépôt est public).
- **Partitions** : uniquement recopiées d'une source vérifiable, pour des mélodies libres de droits. Jamais composées ni reconstituées de mémoire. Les paroles sous les notes (`w:`) sont placées par nos soins, une syllabe par note ; si le placement n'est pas sûr, les paroles restent sous la partition.
- **Couplets sous les notes** : `tools/couplets.js` empile les autres couplets sous la mélodie la partition ne porte que le premier couplet et le refrain, les autres sont en texte dessous. Dans les fichiers `.abc` : une seule ligne `w:` par portée, et `%:couplet` / `%:refrain` marquent le début de chaque partie. Taille à vérifier sur 360 × 657 (téléphone avec les barres du navigateur). La taille s'adapte pour que tout tienne sur l'écran (`layScore` dans `assets/app.js`). Vérifier un chant : `node tools/couplets.js 199`.
- **Histoires** : uniquement des faits sourcés.
- **Pistes audio** : celles listées dans `data/audio-a-confirmer.json` ont été choisies sur leur titre, sans écoute. Réglages → « Vérifier les pistes » permet de les contrôler et de copier un rapport.

La version Google Apps Script (`gas/`) garde son ancienne interface ; la construction ci-dessus ne fait que lire ses fichiers de paroles (`gas/Data*.html`).

Pistes de secours : `data/audio-secours.json`, jouées seulement si YouTube refuse la piste principale dans le pays de l'utilisateur. Les refus rencontrés à l'écoute sont notés dans « Réglages > Vérifier les pistes > Refusées ici ». Ne pas charger toutes les pistes à la suite : YouTube peut alors bloquer l'appareil.

Défilement : un geste tourne toujours une seule page ; des gestes vifs enchaînés accélèrent peu à peu (`PACE` dans `assets/app.js`), toucher l'écran arrête.

Recherche : orthographe exacte d'abord, puis une ou deux fautes par mot (`search`, `near`).

## Avis de la troupe

L’application envoie les avis (`AVIS_URL` dans `assets/app.js`) au site de la troupe, qui garde tout dans son tableur privé. Toutes les heures, `.github/workflows/avis.yml` y lit la liste sans aucun nom (`…/exec?api=avis`), la contrôle, la met dans `data/avis.txt`, recalcule les notes (`tools/avis.js`) et republie si quelque chose a changé. Si la lecture échoue, l’ancien fichier est gardé. Le code du serveur est dans le site de la troupe, pas ici. Test : `node tools/tests/avis.js`.
