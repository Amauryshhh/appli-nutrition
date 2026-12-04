// Section « Sauvegarde » de l'onglet Paramètres : exporter / importer toutes les données.
import { exporterTout, importerTout, versionBase } from '../db.js';
import { verifierSauvegarde, resumeSauvegarde, nomFichier, depuisDerniereSauvegarde } from '../calculs/sauvegarde.js';
import { echapper, html } from './outils.js';
import { icone } from './icones.js';

// Date du dernier export, gardée dans le navigateur (hors de la base : un import ne l'efface pas).
const CLE_DERNIER_EXPORT = 'dernierExport';
const lireDernierExport = () => {
  try {
    return localStorage.getItem(CLE_DERNIER_EXPORT);
  } catch {
    return null;
  }
};

export function creerBlocSauvegarde() {
  const bloc = html(`<div>
    <h2>Sauvegarde</h2>
    <p class="note">Tes données ne sont que sur ce téléphone : si l'appli est supprimée, elles sont perdues.
      Exporte-les de temps en temps dans Fichiers (ou iCloud Drive).</p>
    <p class="note" id="dernier-export"></p>
    <button type="button" class="bouton principal" id="exporter">${icone('exporter')} Exporter mes données</button>
    <button type="button" class="bouton" id="importer">${icone('importer')} Importer une sauvegarde</button>
    <input type="file" id="fichier" accept=".json,application/json" hidden />
    <div id="import"></div>
  </div>`);
  const $ = (s) => bloc.querySelector(s);
  const zoneImport = $('#import');

  const majDernierExport = () => {
    $('#dernier-export').textContent = `Dernière sauvegarde : ${depuisDerniereSauvegarde(lireDernierExport())}.`;
  };
  majDernierExport();

  // ---- Export ----
  $('#exporter').addEventListener('click', async () => {
    const contenu = JSON.stringify(await exporterTout());
    const fichier = new File([contenu], nomFichier(), { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [fichier] })) {
        // iPhone : feuille de partage iOS (« Enregistrer dans Fichiers », AirDrop, mail…).
        await navigator.share({ files: [fichier], title: 'Sauvegarde nutrition' });
      } else {
        // PC : simple téléchargement.
        const url = URL.createObjectURL(fichier);
        const lien = Object.assign(document.createElement('a'), { href: url, download: fichier.name });
        lien.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      if (e.name === 'AbortError') return; // partage annulé : rien n'a été sauvegardé
      alert(`Export impossible : ${e.message}`);
      return;
    }
    try {
      localStorage.setItem(CLE_DERNIER_EXPORT, new Date().toISOString());
    } catch {
      /* stockage indisponible : pas grave, seul le rappel est perdu */
    }
    majDernierExport();
  });

  // ---- Import : choisir le fichier, vérifier, montrer le résumé, puis confirmer ----
  $('#importer').addEventListener('click', () => $('#fichier').click());
  $('#fichier').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = ''; // pour pouvoir rechoisir le même fichier
    if (!f) return;
    let lu;
    try {
      lu = JSON.parse(await f.text());
    } catch {
      lu = null; // pas du JSON : verifierSauvegarde renverra le bon message
    }
    afficherVerification(lu);
  });

  function afficherVerification(lu) {
    const { erreurs, donnees } = verifierSauvegarde(lu, versionBase());
    if (erreurs.length) {
      zoneImport.innerHTML = `<ul class="erreurs">${erreurs.map((m) => `<li>${echapper(m)}</li>`).join('')}</ul>`;
      return;
    }
    const date = lu.date ? new Date(lu.date).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : 'date inconnue';
    zoneImport.innerHTML = '';
    zoneImport.append(html(`<div class="carte confirmation-import">
      <strong>Sauvegarde du ${echapper(date)}</strong>
      <p>${echapper(resumeSauvegarde(donnees))}</p>
      <p class="depasse">L'import remplace toutes les données actuelles de l'appli.</p>
      <button type="button" class="bouton danger" id="confirmer-import">Remplacer mes données</button>
      <button type="button" class="bouton secondaire" id="annuler-import">Annuler</button>
    </div>`));
    $('#annuler-import').addEventListener('click', () => (zoneImport.innerHTML = ''));
    $('#confirmer-import').addEventListener('click', async () => {
      try {
        await importerTout(donnees);
      } catch (err) {
        zoneImport.innerHTML = `<ul class="erreurs"><li>Import échoué, rien n'a été modifié (${echapper(err.message)}).</li></ul>`;
        return;
      }
      // Recharger l'appli pour repartir proprement de la nouvelle base.
      location.reload();
    });
    zoneImport.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return bloc;
}
