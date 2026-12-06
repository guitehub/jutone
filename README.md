# Jutone — labo du son

Un labo du son dans le navigateur, construit avec [Tone.js](https://tonejs.github.io/) : diapason, clavier,
accordeur, battements, entraînement de l'oreille et table de mixage d'ambiances. Le projet est parti en mai 2020
d'un oscillateur, d'un slider et de huit boutons pour reproduire un diapason ; cette version d'origine est
conservée intacte dans [`public/2020/`](public/2020/).

Rien à installer, rien à compiler : du HTML, du CSS, des modules JavaScript et Tone.js 15 copié dans le dépôt.
Aucun son enregistré : tout est synthétisé en direct.

## Lancer

La page doit être servie en HTTP : les modules JavaScript ne se chargent pas en ouvrant `index.html` d'un
double-clic (`file://`). N'importe quel serveur statique pointé sur `public/` convient :

```bash
# serveur nginx local du poste (cf. ~/WEBSERVER.md) → http://jutone.localhost:8800
ln -s ~/jutone/public ~/sites/jutone

# ou, sans rien configurer → http://localhost:8000
cd public && python3 -m http.server 8000
```

Le micro (onglet Accordeur) n'est autorisé par les navigateurs que sur `localhost` ou en HTTPS.

**Navigateurs** : Chrome, Edge, Firefox et Safari récents. Sur Chrome et Edge, les lettres du clavier
d'ordinateur affichées sur le piano suivent la disposition réelle ; ailleurs, AZERTY si le navigateur est
en français, QWERTY sinon.

## Les onglets

### Diapason

Un oscillateur dont on règle la fréquence entre 20 et 2000 Hz.

- Lecture et arrêt avec fondu (pas de clic), glissando réglable entre deux fréquences.
- Réglage par curseur logarithmique, saisie en hertz ou par nom de note (`A4`, `C#3`, `Bb2`), boutons ±1 cent,
  ±10 cents, ±demi-ton, ±octave, et ◎ pour recaler sur la note la plus proche.
- Affichage de la note la plus proche (notation anglaise et française) et de l'écart en cents, avec une jauge
  qui passe au vert sous 2 cents ; le bouton de la note jouée s'allume.
- Timbres : sinus, triangle, carré, scie, ou 8 tirettes d'harmoniques à doser à la main.
- Oscilloscope stabilisé et spectre avec repères d'octaves.

### Clavier

Un synthé polyphonique sur deux octaves.

- 5 sons (diapason, piano électrique, orgue, chiptune, nappe), réverbération réglable, sustain.
- Jouable à la souris, au doigt (plusieurs doigts, glissando) ou au clavier d'ordinateur ; la vélocité dépend
  de la hauteur où l'on frappe la touche.
- Reconnaissance des accords joués, renversements compris (`C`, `Am7`, `C/E`…), et des intervalles à deux notes.
- Enregistrer, puis rejouer ce qu'on vient de jouer.

### Accordeur

Le micro écoute et indique la note et sa justesse.

- Détection de hauteur par l'algorithme YIN, précise à moins d'un cent sur des signaux de test.
- Jauge en cents, historique de la justesse, niveau et forme d'onde du micro.
- Modes chromatique, guitare (standard et drop D), basse 4 cordes, ukulélé, violon, violoncelle : la corde
  visée s'allume, une corde tenue juste une seconde est marquée accordée, un clic sur une corde la verrouille
  et joue sa note de référence.
- Le son du micro reste dans la page : rien n'est enregistré ni envoyé.

### Battements

Deux diapasons presque d'accord, pour entendre et voir les battements.

- Note de base, intervalle (unisson à octave), tempérament égal ou intonation juste, désaccord de ±30 cents.
- Fréquences, nombre de battements par seconde, écart à l'intervalle pur, enveloppe animée sur 2 secondes.
- Option « un diapason par oreille » pour les battements binauraux au casque.
- Une explication du phénomène et des tempéraments sous le schéma.

### Oreille

Un jeu d'entraînement auditif.

- Trois exercices : intervalles, types d'accords, notes (après un La de référence).
- Niveau facile ou complet ; score, série en cours et meilleure série.

### Ambiances

Une table de mixage d'ambiances entièrement synthétisées.

- 10 couches : bruit blanc, rose ou brun, pluie, vagues, vent, feu de bois, orage, grillons (et un hibou),
  bourdon, carillons, battements binauraux. Chacune a son interrupteur, son volume, ses réglages et son vumètre.
- 7 scènes prêtes à l'emploi (Pluie au chalet, Bord de mer, Nuit d'été, Concentration, Sommeil, Tempête,
  Temple zen) et un mélange au hasard.
- Évolution lente (les volumes dérivent pour éviter l'effet de boucle), égaliseur 3 bandes, minuteur de
  sommeil de 15 min à 1 h 30 avec fondu sur la dernière minute, spectrogramme défilant.
- « Partager » copie un lien qui recrée le mélange.
- L'ambiance continue quand on change d'onglet : on peut jouer du clavier sous la pluie.

### Réglages communs

- **La de référence** (en haut à droite) : 440 Hz par défaut, de 380 à 480 Hz. Il retend le diapason, le
  clavier, l'accordeur, les battements, l'oreille et le bourdon.
- **Volume général**, suivi d'un limiteur qui protège les oreilles et les enceintes.

## Raccourcis

| Onglet | Touche | Action |
| --- | --- | --- |
| Diapason | `Espace` | Lecture / arrêt |
| Diapason | `↑` `↓` sur l'affichage (ou molette, ou glisser) | ±10 cents ; avec `Maj` : ±1 cent |
| Diapason | `Page↑` `Page↓` sur l'affichage | ±1 demi-ton |
| Clavier | `Q S D F G H J K L M` (AZERTY) | Touches blanches, de Do à Mi |
| Clavier | `Z E T Y U O P` (AZERTY) | Touches noires |
| Clavier | `←` `→` | Octave précédente / suivante |
| Clavier | `Espace` (maintenu) | Sustain |
| Battements | `Espace` | Écouter / arrêter |
| Oreille | `Entrée` ou `N` · `R` · `1` à `9` | Nouvelle question · réécouter · répondre |
| Ambiances | `Espace` | Lecture / pause |

Un double-clic remet à zéro le volume et l'égaliseur généraux des ambiances, ainsi que le désaccord des battements.

## Données enregistrées

Le navigateur retient localement (localStorage) le La de référence, le volume général, le son du clavier,
l'instrument de l'accordeur, la meilleure série de l'onglet Oreille et le dernier mélange d'ambiances.
Aucune donnée ne quitte la machine.

## Structure

```
public/                 le site (seul dossier à servir)
  index.html            la page et ses 6 onglets
  css/jutone.css        le style (couleurs en variables en haut du fichier)
  js/main.js            onglets, réglages communs, raccourcis
  js/audio.js           sortie son (volume, limiteur), analyseurs, sons du clavier
  js/music.js           notes, fréquences, cents, intervalles, accords
  js/pitch.js           détection de hauteur YIN
  js/scope.js           oscilloscope, spectre, spectrogramme
  js/modes/             un module par onglet : fork, keys, tuner, beats, ear, ambiance
  vendor/Tone.js        Tone.js 15.1.22
  2020/                 la version d'origine
tests/                  tests automatisés (théorie musicale, détection de hauteur)
```

Chaque module d'onglet exporte un objet avec, au besoin, `init()`, `activate()`, `deactivate()`,
`keydown()` et `keyup()` ; `main.js` les appelle au chargement, au changement d'onglet et sur les touches.

## Développement

- Modifier un fichier, recharger la page : pas d'étape de compilation.
- Tests : `node --test` à la racine du dépôt (Node 18 ou plus, aucune dépendance).
- Tone.js est chargé une fois par `<script>` et utilisé comme variable globale `Tone` dans les modules
  (signalé par `/* global Tone */` en tête de fichier). Pour le mettre à jour : remplacer
  `public/vendor/Tone.js` par le fichier `build/Tone.js` du paquet npm `tone`.
- Interface et commentaires en français.

Points d'entrée pour les modifications courantes : les sons du clavier dans `PRESETS` (`js/audio.js`), les
scènes et couches d'ambiance dans `SCENES` et `LAYERS` (`js/modes/ambiance.js`), les instruments de
l'accordeur dans `INSTRUMENTS` (`js/modes/tuner.js`), les accords reconnus dans `CHORDS` (`js/music.js`).

## Crédits

- [Tone.js](https://github.com/Tonejs/Tone.js) de Yotam Mann, licence MIT (`public/vendor/Tone.js.LICENSE.txt`).
- Algorithme YIN : A. de Cheveigné et H. Kawahara, « YIN, a fundamental frequency estimator for speech and
  music », *Journal of the Acoustical Society of America*, 2002.

## Historique

| Version | Date | Changements |
| --- | --- | --- |
| v2.0 | déc. 2026 | Réécriture complète : 6 onglets, Tone.js 15, sans jQuery ni Bootstrap, tests automatisés |
| v0.5.03 | mai 2020 | Version complète d'origine |
| v0.4.21 | mai 2020 | Contrôle par saisie de la fréquence |
| v0.3.12 | mai 2020 | Contrôle par boutons de notes |
| v0.2.42 | mai 2020 | Contrôle par slider |
