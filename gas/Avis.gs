/**
 * Avis du carnet de chants : reçoit les réponses de l'application, les garde dans un tableur privé,
 * puis écrit data/avis.txt sur GitHub (sans aucun nom). Projet Apps Script à part.
 *
 * Mise en service (une fois) :
 *  1. script.google.com > Nouveau projet, coller ce fichier.
 *  2. Paramètres du projet > Propriétés du script : GITHUB_TOKEN = jeton « fine-grained » limité au dépôt
 *     Carnet-de-chants, droit « Contents : Read and write ». Ne jamais l'envoyer à personne.
 *  3. Exécuter la fonction installer() et accepter les autorisations.
 *  4. Déployer > Application Web : exécuter en tant que « Moi », accès « Tout le monde ».
 *  5. Mettre l'adresse …/exec dans AVIS_URL (assets/app.js).
 */
var DEPOT = 'JavaBatchCSS/Carnet-de-chants';

function installer() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SEL')) p.setProperty('SEL', Utilities.getUuid() + Utilities.getUuid());
  if (!p.getProperty('TABLEUR')) {
    var t = SpreadsheetApp.create('Carnet de chants - avis (privé)');
    t.getSheets()[0].setName('Journal').appendRow(['date', 'identifiant', 'appareil', 'réponses']);
    p.setProperty('TABLEUR', t.getId());
  }
  ScriptApp.getProjectTriggers().forEach(function (d) { ScriptApp.deleteTrigger(d); });
  ScriptApp.newTrigger('publier').timeBased().everyHours(1).create();
}

function journal() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('TABLEUR')).getSheetByName('Journal'); }

// « Le Goff-Martin » et « Éloïse » deviennent « le-goff-martin.eloise ».
function simple(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

function propre(o, verifier) {
  var r = {}, n = 0;
  for (var k in o || {}) if (/^[0-9a-z-]{1,80}$/.test(k) && n < 300 && verifier(o[k])) { r[k] = o[k]; n++; }
  return r;
}
function entre(v, min, max) { return typeof v === 'number' && v % 1 === 0 && v >= min && v <= max; }

function doPost(e) {
  var rep = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var c; try { if (e.postData.contents.length > 40000) throw 0; c = JSON.parse(e.postData.contents); } catch (x) { return rep({ ok: false }); }
  var nom = simple(c.nom), prenom = simple(c.prenom);
  if (nom.length < 2 || prenom.length < 2 || !/^[a-f0-9]{32}$/.test(c.appareil)) return rep({ ok: false });
  var donnees = {
    a: propre(c.a, function (v) { return Array.isArray(v) && v.length === 2 && entre(v[0], 0, 10) && entre(v[1], 0, 6); }),
    c: propre(c.c, function (v) { return entre(v, 1, 3); })
  };
  var verrou = LockService.getScriptLock(); verrou.waitLock(20000);
  try { journal().appendRow([new Date(), nom + '.' + prenom, c.appareil, JSON.stringify(donnees)]); } finally { verrou.releaseLock(); }
  return rep({ ok: true });
}

// Une ligne par personne (sa dernière réponse), sous un numéro illisible : les noms restent dans le tableur.
function contenu(lignes, sel) {
  var dernier = {};
  lignes.forEach(function (l) { dernier[l[1]] = l[3]; });
  return '# Fichier écrit automatiquement : ne pas modifier à la main.\n' + Object.keys(dernier).sort().map(function (qui) {
    var num = Utilities.computeHmacSha256Signature(qui, sel).slice(0, 16).map(function (o) { return ('0' + (o & 255).toString(16)).slice(-2); }).join('');
    return 'CARNET1 ' + num + ' ' + dernier[qui];
  }).sort().join('\n') + '\n';
}

function publier() {
  var p = PropertiesService.getScriptProperties();
  var texte = contenu(journal().getDataRange().getValues().slice(1), p.getProperty('SEL'));
  var url = 'https://api.github.com/repos/' + DEPOT + '/contents/data/avis.txt';
  var entetes = { Authorization: 'Bearer ' + p.getProperty('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' };
  var actuel = JSON.parse(UrlFetchApp.fetch(url + '?ref=master', { headers: entetes }).getContentText());
  var code = Utilities.base64Encode(texte, Utilities.Charset.UTF_8);
  if (actuel.content.replace(/\s/g, '') === code) return;
  UrlFetchApp.fetch(url, { method: 'put', headers: entetes, contentType: 'application/json',
    payload: JSON.stringify({ message: 'Avis de la troupe', content: code, sha: actuel.sha, branch: 'master' }) });
}
