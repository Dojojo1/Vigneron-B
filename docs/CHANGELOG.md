# Historique

## 2026-12-22

- **Quota d'heures pour le salaire** : nouvelle case « Heures min. pour le salaire » par grade dans
  Réglages des grades (0 = aucun minimum, décimales acceptées). Sous ce minimum d'heures de service
  dans la semaine, le salaire fixe du grade n'est pas versé ; les recrutements restent payés et la
  prime ne change pas. Recrue du jeudi ou après : non exigé, comme le quota de bouteilles. Quotas &
  grades affiche « heures faites / minimum · pas de salaire », la Fiche de compta « heures min. non
  faites » sous le salaire.

- **Reste sur le compte** : bloc en tête du Récapitulatif de la Comptabilité, avec une case où
  taper ce qu'il y a sur le compte maintenant (gardée dans le navigateur, par semaine ; au départ, le
  solde réel saisi). Il montre ce qu'il restera une fois la paie versée et l'impôt DOT payé :
  compte − salaires et primes pas encore cochés « Versé » − impôt DOT (1 000 000 − 200 000 −
  200 000 − 200 000 = 400 000). Ce qui est déjà coché « Versé » n'est pas retiré une deuxième fois.
  La case ne touche pas au solde réel du contrôle DOT.

- **Report annulable** : dans la Fiche de compta, la fenêtre du salaire ou de la prime propose
  « Annuler le report reçu de la semaine passée » quand il y en a un (après une erreur de saisie).
  Coché, le report compte pour 0 cette semaine et ne revient pas la suivante ; « report annulé
  (montant) » s'affiche sous la case. Enregistré avec le montant fixé à la main (journal :
  `salary_fixed` / `prime_fixed`, champ `carryDropped`) ; décocher le rend.

- **Prime versée en salaire, par grade** : nouvelle case dans Réglages des grades (bloc « Quota et
  paie »). Cochée, la prime de l'employé (report compris) passe en salaire tant que le salaire
  maximum de la tranche DOT n'est pas atteint ; seul le reste est payé en prime, plafonné et reporté
  comme avant (25 000 de salaire, 25 000 de prime, plafond 50 000 : 50 000 de salaire, 0 de prime).
  La Fiche de compta affiche « dont prime +… » sous le salaire. Le bénéfice et les impôts suivent le
  nouveau total des salaires. Décochée par défaut : rien ne change pour les grades existants.

- **Prime d'une semaine passée : grade de cette semaine-là.** Avant, une montée de grade faite après
  la semaine recalculait sa prime, son quota et son salaire avec le nouveau grade (un versement déjà
  fait apparaissait alors incomplet). Le site prend maintenant le grade tenu à la fin de la semaine,
  retrouvé dans les logs d'embauche et de « Modification du grade ».

## 2026-12-21

- **Salaire modifiable** : dans la Fiche de compta, un clic sur le salaire d'un employé ouvre une
  fenêtre pour le fixer à la main pour la semaine (raison facultative, journal :
  `salary_fixed`). Il remplace le salaire calculé (grade, recrutements, direction) ; « fixé à la
  main » s'affiche sous le montant. Le plafond du barème et le report s'appliquent toujours, et le
  bénéfice, les impôts et le contrôle du compte suivent. Vide : retour au salaire calculé.
- **Prime modifiable, 0 compris** : avant, taper 0 dans la fenêtre de prime effaçait la correction
  au lieu de mettre la prime à zéro (et la prime d'office du Patron ne pouvait pas baisser). La
  prime se fixe maintenant comme le salaire : le montant tapé est la prime de la semaine (journal :
  `prime_fixed`), « fixée à la main » s'affiche dessous, vide la rend au calcul. Même fenêtre depuis
  la Fiche de compta et l'onglet Primes (« Modifier »). Les anciennes corrections restent comptées.
  Une correction plus grande que la prime ne donne plus une prime négative.
- **Départs : transcript puis ticket supprimé, tout seul** (Réglages des grades, case et ID du
  salon des transcripts ; vinbot). Au départ de l'entreprise, la fiche et toutes les photos du
  ticket vont dans le salon des fiches ; le transcript (une ligne et un fichier HTML lisible sans
  Ticket Tool, avec toutes les infos et les photos) dans le salon des transcripts ; puis le ticket est
  supprimé. Transcript raté ou ticket douteux : ticket gardé et déplacé, comme avant.
- Page Employés : bouton **« Transcript et suppression du ticket »** pour chaque ancien employé
  (compte Discord relié et salon des transcripts réglé), pour les départs trop anciens pour le
  signalement automatique. Même travail de vinbot, ticket supprimé même sans la case cochée.
- Page Employés : **« Vider une catégorie de tickets »** (anciens départs). Pour chaque ticket de
  la catégorie choisie, vinbot poste la fiche et les photos dans le salon des fiches, le transcript
  dans le salon des transcripts, puis supprime le ticket ; bilan dans son salon d'alertes (tickets
  gardés et pourquoi). Les catégories des tickets des grades sont refusées ; une seule catégorie à
  la fois. Les salons de travail rangés dans la catégorie (fiches de départ, transcripts, secours,
  annonces de grade) ne sont jamais touchés.
- Historique Factures (ADR 0015) mis en pause à la demande du propriétaire ; l'étape 1 est gardée
  de côté (voir PLAN.md).

## 2026-12-20

- Comptabilité : la page s'ouvre sur **Fiche de compta** ; le Récapitulatif reste un onglet à part.
  La barre du relevé et des captures, plus petite, n'apparaît que dans les onglets de la
  Déclaration.
- **Versé coché tout seul** : les versements vus dans le jeu (logs de paie de la semaine suivante)
  sont rapprochés de chaque ligne de « À verser », par identifiant puis par nom, en additionnant
  salaire et prime. Ligne couverte : case cochée, « versé le … ». Versement partiel : « x sur y ».
  Les versements à quelqu'un qui n'a rien à recevoir sont listés à part. L'onglet « Paie versée »
  disparaît (fusionné dans « À verser »).
- Bandeau des chiffres DOT : écart avec la semaine passée sous chaque chiffre (↑ +12 %).
- Récapitulatif : carte **« Avant la tranche suivante »** (bénéfice restant avant le taux
  suivant, dépenses déductibles encore possibles sous le plafond de 2 M$) à la place de
  « Activité du domaine » ; les ventes de vin passent en tête des meilleurs vendeurs.
- Listes de contrôle (Contrôle, À vérifier, autres versements) en 16 px.
- **Comptabilité refaite (ADR 0014)** : les cinq chiffres DOT en haut de la page, la barre du
  relevé juste dessous, puis les onglets en trois rangées : Comptes, **Déclaration** (ses six
  onglets, qui quittent leur page) et Logs du jeu. La page « Déclaration » renvoie maintenant vers
  la Comptabilité et sort du menu. « La semaine en chiffres » devient l'onglet **Récapitulatif**,
  ouvert en arrivant : paie de la semaine (et combien est versé), contrôle du compte, activité,
  meilleurs vendeurs et liste « À faire » qui mène au bon onglet. Tableaux plus soignés : cadre
  arrondi, en-tête teinté, lignes alternées, montants alignés à droite.
- **Paie versée rattachée à la bonne semaine** : la paie d'une semaine se verse la semaine
  suivante (lundi ou mardi). La Comptabilité de la S50 montre donc les salaires et primes versés
  pendant la S51 (onglet « Paie versée », colonne « Versé » des Primes, carte « Paie de la semaine
  versée »). Avant, ils tombaient dans la semaine du versement. Testé, changement d'heure compris.
- Fiche de compta : le tableau défile dans son propre cadre (70 % de la hauteur de l'écran), les
  titres des colonnes restent en haut ; la page ne s'allonge plus.
- **Fiche de compta modifiable** : bouton « Modifier la fiche » au-dessus du tableau. Nom, rang et
  les six colonnes du jeu (factures, runs, ventes, total entreprise, part employé, salaires ¼ h) se
  corrigent dans le tableau ; on peut ajouter ou retirer une ligne. « Enregistrer la fiche »
  remplace la fiche de la semaine (journal : `accounting_sheet_edited`) ; salaire, prime, à verser,
  bénéfice et contrôle du compte se recalculent. Un montant illisible est refusé avant l'envoi, et
  le navigateur prévient si on quitte avec des changements. La prime se corrige d'un clic sur son
  montant (même fenêtre que l'onglet Primes). Le salaire reste réglé dans Réglages des grades.
- **Paie plafonnée par le barème DOT, avec report** : chaque employé touche au plus le salaire et
  la prime maximum de la tranche ; le surplus revient la semaine suivante dans la même case
  (« reporté 17 500 $ » sous le montant, « dont report » la semaine d'après). Premier report : S51 →
  S52. Les **recrutements** sont maintenant un **salaire** (tous les grades), plus une prime. Un
  employé parti avec un report est payé mais sa ligne est **en rouge**, à décider. Testé (exemple :
  prime 60 000 $ en tranche 29 % → 42 500 $ versés, 17 500 $ reportés).
- Contrôle du compte : la ligne des dépenses s'appelle « Dépenses de la Déclaration » (« #1 »,
  montant payé, sans les salaires) pour ne plus la confondre avec les dépenses déductibles du
  bénéfice, qui comptent les salaires.
- Fiche de compta : colonne « Quota » retirée (l'info est dans Primes et Quotas & grades ; la
  prime reste calculée pareil). Ailleurs, la pastille du quota à 85 % dit seulement « Prime 50 % ».
- Contrôle du compte : les salaires de la colonne « Salaire » (grade, barème pour la direction)
  sont aussi retirés du solde attendu, sur leur propre ligne : ils sont versés depuis le compte.
  Ils restent déduits du bénéfice (confirmé) ; les salaires ¼ h, eux, ne sortent que du compte.
- Comptabilité : les trois blocs (chiffres de la semaine, calcul détaillé, contrôle du compte) et
  l'encadré de la Déclaration passent dans **« Fiche de compta »**, à côté de la fiche du jeu
  resserrée (texte 14 px, marges réduites) : tout tient sur la page, sans défiler sur le côté. Sur
  un écran moyen, les deux blocs passent sous la fiche, côte à côte. L'onglet « Barème DOT » ne
  garde que le barème.
- Contrôle du compte : les salaires retirés sont maintenant la colonne **« Salaires ¼ h »** de la
  fiche du jeu (ce que l'entreprise a versé pour le service), au lieu des salaires fixes des grades.
  Les dépenses sont retirées au montant payé ; les subventions n'entrent pas dans le calcul (la DOT
  les connaît). Règles confirmées par le propriétaire.
- Barème DOT : nouveau bloc **« Contrôle du compte »**, la vérification de la DOT. Solde attendu =
  solde réel de la semaine passée + CA total − dépenses déductibles (montant payé) − primes −
  salaires − retraits « #2 » ; tout est calculé sauf le **solde réel**, saisi chaque semaine par le
  propriétaire. L'écart réel − attendu est montré (normal avec le blanchiment). Le solde réel et la
  **note pour le DOT** sont maintenant enregistrés **sur le site** par semaine (plus dans le
  navigateur) : le solde d'une semaine sert de départ à la suivante. L'ancien champ « relevé du
  compte » (gardé dans le navigateur) est remplacé. Testé.
- Barème DOT : bénéfice en vert (rouge en perte), reste après primes en rouge quand il est
  négatif, avec l'alerte « Les dépenses, les impôts et les primes dépassent le CA de la semaine ».
  Nouveau champ **« Note pour le DOT »**, gardé dans le navigateur pour la semaine, comme le relevé
  du compte. Les tranches du barème tiennent sur une ligne.
- Barème DOT : encadré **« Déclaration prise en compte »** sous le bandeau. Il dit ce que la
  Déclaration apporte au calcul (factures dans le CA, dépenses « #1 » déductibles à la part de leur
  catégorie) et ce qu'elle contient hors calcul (retraits « #2 », subventions, salaires et primes du
  relevé). Si la Déclaration de la semaine n'est pas collée, un avertissement le dit, avec un lien
  pour la coller. Les montants gardent le « $ » collé au chiffre (plus de « $ » seul à la ligne).
- Comptabilité, onglet « Barème DOT » : bandeau des cinq chiffres de la semaine (CA brut, dépenses
  déductibles et part du plafond de 2 000 000 $, bénéfice, **impôts à payer**, reste après primes)
  et **calcul détaillé** ligne à ligne (repliable), avec les plafonds de la tranche. Impôts =
  bénéfice × taux de sa tranche (rien sous 100 $) ; reste = bénéfice − impôts − primes (non
  déductibles). Le relevé du compte bancaire (après salaires) se saisit à la main, gardé dans le
  navigateur pour la semaine, et donne le compte après impôts et primes. Calcul du bénéfice
  revérifié, impôts testés.
- Gestion Machines : texte d'explication du haut retiré (demande du propriétaire).
- Conseil des Accès : « Rôles du domaine » fermé par défaut, sur une ligne plus compacte.
- Ordre du menu : le grand bloc du Conseil des Accès devient une petite pastille « Ordre du menu »
  dans le bandeau, à côté de « Mode léger », visible du propriétaire seul et sur toutes les pages
  (cachée sur téléphone, où le menu se glisse mal). La consigne du menu de gauche est raccourcie,
  lisible et reste en haut quand le menu défile. Testé : déplacement enregistré, gardé après
  rechargement.
- Tableau de bord, visuel : « Mode léger » devient une petite pastille dans le bandeau, à côté de
  l'état du bot, sur toutes les pages. Les cartes du tableau de bord remontent juste sous le
  bandeau. Petits textes du lot agrandis (« Cycle de 4 h 45 », « 5 machines », « Voir les lots »,
  boutons du bas, pied de page). Sur téléphone, l'état du bot devient un point coloré et le mode
  léger un simple interrupteur, à gauche (ils chevauchaient la date). Vu sur ordinateur et
  téléphone.
- Tableau de bord : **« Gain entreprise estimé » corrigé**. L'entreprise gagne 15 % du montant des
  lots lancés dans la semaine (150 000 $ pour un lot de 1 000 000 $). L'ancien site comptait
  150 000 $ par machine, cinq fois trop ; règle confirmée par le propriétaire, testée.
- Tableau de bord : « Lancer un lot » et « Tout voir » agrandis et éclaircis.
- Conseil des Accès : bouton **« Retirer de la liste »** pour les comptes Discord (les accès par
  code gardaient seuls « Supprimer »). Le compte quitte la liste et ses sessions sont coupées ; un
  accès révoqué le reste. Sans blocage, il revient dans la liste à sa prochaine connexion Discord.
- Déclaration : les captures sont gardées **sur le site** (ADR 0013), plus dans le navigateur :
  elles reviennent sur tout appareil connecté, 5 semaines. Celles qu'un navigateur gardait déjà
  sont envoyées au site à la première ouverture. Hors sauvegarde quotidienne (trop lourdes).
- Doc rangée : plan marqué terminé (étapes et inventaire), état du projet résumé (l'historique
  reste ici).
- Réglages des grades : deux grades peuvent avoir le même rôle Discord (Vendeur et Vendeur
  confirmé). Avant, tout l'enregistrement était refusé, rôle du Patron compris : c'était la cause
  des réglages « qui ne restent pas ». À la montée, le rôle donné n'est jamais retiré.
- Réglages des grades : un rôle enregistré mais absent de la liste Discord s'affiche « Rôle
  introuvable sur Discord » au lieu de « Aucun », et n'est plus effacé au prochain enregistrement.
- Réglages des grades : chaque grade devient une carte (rang, nom, employés, flèches et « Retirer »
  en haut), ses cases rangées en trois groupes : Grade et montée, Quota et paie, Ticket Discord.
- Réglages des grades : deux catégories Discord au même nom (les deux « Saisonnier ») sont
  numérotées « · 1 », « · 2 » dans les listes. Essai sur le vrai site, à la demande du
  propriétaire, avec un accès par code : enregistrement, rechargement, valeur remise à l'origine.
- Conseil des Accès : « Réglages des grades » se donne maintenant à un rôle ou à un accès par code,
  comme les autres pages (avant : propriétaire seul). Seul le Conseil reste au propriétaire ;
  Classements suit toujours la case Statistiques.
- Réglages des grades : un enregistrement refusé reste affiché à côté du bouton (avant, une bulle
  disparaissait seule et rien n'était enregistré). Le message dit quel grade et quelle case posent
  problème, ou quels grades ont le même rôle Discord ; une coupure du site est aussi signalée.
- Réglages des grades : jusqu'à 3 catégories de ticket par grade (Discord limite une catégorie à
  50 salons). vinbot laisse le ticket s'il est déjà dans l'une d'elles, sinon le range dans la
  première qui a de la place. Une catégorie déjà réglée est relue comme la première de la liste.
- Réglages des grades : l'explication en haut retirée. Un changement pas encore enregistré est
  signalé à côté du bouton, et le navigateur prévient avant de recharger ou de quitter la page.
- Déclaration : une capture collée juste à l'ouverture de la page n'est plus écrasée par les
  captures déjà gardées ; le navigateur est prié de garder les captures pour de bon.
- Revue stricte du code du site et du bot, sans aucun changement visible :
  - lecture et écriture des réglages réunies dans `server/settings-store.ts` (`readSetting`,
    `writeSetting`) au lieu d'être recopiées dans une quinzaine de fichiers ;
  - page Comptabilité dans son propre fichier (`accounting-page.tsx`) : `staff-pages.tsx` passe de
    1 394 à 740 lignes ;
  - formats de date, d'heure et d'argent en double supprimés (un seul endroit chacun) ;
  - nettoyage des textes reçus des formulaires partagé (`server/input.ts`) ;
  - bot : alias inutilisé retiré, le prix de la tombola passe par la même lecture des montants que
    les ventes.

## 2026-12-19

- Montées de grade restructurées après une revue stricte, sans changement visible :
  - annulation sûre même si vinbot prend la montée au même moment (avant, la personne pouvait
    rester promue sur Discord) ; annuler deux fois ne crée plus de retour en trop ;
  - un clic en double est refusé dans la transaction, pour une montée seule comme groupée ;
  - règles réunies dans `server/staff/promotion-store.ts`, page Quotas dans son propre fichier
    (`quotas-page.tsx`, outils communs dans `staff-common.tsx`) : `staff-pages.tsx` passe de 1 769
    à 1 394 lignes, `staff-actions.ts` de 522 à 315.
- Tests : la base jetable locale (`prisma dev`) cassait au 2e ou 3e lancement (« Server has closed
  the connection »). Chaque test n'ouvre plus qu'une connexion, et bot-link partage la sienne avec
  le site (`shareTestDatabase`) : 10 lancements de suite sans échec.
- Quotas & grades : bouton **« Tout monter de grade »** (ADR 0012). Une fenêtre liste les promus
  (cochés par défaut), le message de l'annonce modifiable (`{promotions}` = la liste par grade) et
  son aperçu. vinbot change les rôles, range chaque ticket perso dans la catégorie du grade, met
  l'emoji du grade devant son nom, puis poste une seule annonce. Réglages des grades : catégorie et
  emoji du ticket par grade. Une montée déjà envoyée est marquée « Montée envoyée » ou « Montée
  faite ».
- Annonce des montées : le message proposé reprend le modèle du propriétaire, avec le cadre en
  haut et la signature du Patron et du Co-Patron côte à côte en bas.
- Quotas & grades : bouton **« Annuler la montée »** à côté d'une montée envoyée ou faite (la
  personne ne veut pas monter, ou essai). Pas encore prise par vinbot, elle est retirée ; sinon
  vinbot remet l'ancien grade (rôles, catégorie et emoji du ticket), sans annonce. La personne
  redevient proposée.
- Fiche de compta : la longue note au-dessus du tableau est remplacée par le **numéro de la
  semaine de l'année** (« Semaine 51 »), avec un rappel seulement si la fiche du jeu n'est pas collée.
- Plus compact : sur la Déclaration, relevé et captures dans un seul cadre d'une ligne (état à
  gauche, boutons à droite, sans explications). Dans la Comptabilité, le barème DOT quitte le haut
  de la page pour son propre onglet « Barème DOT » : le calcul ligne à ligne puis le barème entier,
  tranche de la semaine surlignée.
- Barème DOT : le Patron et le Co-Patron reçoivent aussi le **salaire max** de la tranche (patron /
  employé), déduit du bénéfice ; le site retient la tranche la plus haute qui tient une fois ces
  salaires déduits. Recrue du jeudi ou après **sans prise de service** : pas d'averto, mais pas de
  prime.
- Comptabilité : **prime du Patron et du Co-Patron calculée par le barème DOT 2026** (ADR 0011).
  Bénéfice de la semaine = CA brut (fiche du jeu + factures et encaissements de la Déclaration) −
  déductible (dépenses déductibles à la part de leur catégorie + salaires fixes, plafond 2 000 000 $).
  Patron : « prime max patron » ; Co-Patron : « prime max employé ». Cadre « Barème DOT 2026 » qui
  détaille le calcul ; chiffres des cartes de la Comptabilité en 22 px. Testé sur une base jetable.
- Quotas : **recrue du jeudi ou après** (jeudi 00:00, heure de Bruxelles, d'après le log de
  recrutement). Sans quota fait, ou sans prise de service, elle n'est pas « Quota non fait » (pas
  d'averto) mais « Recrue jeudi ou après », avec sa prime entière. Quota fait : « Quota fait »
  comme tout le monde. Testé (mercredi 23:59 compte encore, jeudi 00:00 non).
- Comptabilité : **« À verser » = salaire + prime**, et nouvel onglet **« À verser »** pour les
  versements faits à la main dans le jeu : seulement ceux qui ont quelque chose à recevoir, trois
  colonnes (nom, montant, case « Versé »). Un clic copie le nom ou le montant (chiffres seuls) ; la
  case est gardée sur le site (après F5 et sur un autre PC) ; compteur « 3 sur 13 versés · reste …
  à verser ». Sur la fiche de compta, une ligne sans rang (« - ») est une démission à 0 % : ni prime
  ni salaire, même si le site connaît encore la personne. Essayé dans un navigateur sur de fausses
  données.
- Comptabilité : **salaire fixe par grade** (nouvelle case « Salaire fixe » dans Réglages des
  grades) et colonne « Salaire » avant la prime. « Tout copier » donne ce salaire dans la colonne
  Salaire du tableau de paie, et plus la « Part employé » (argent reçu en poche dans le jeu, gardée à
  l'écran pour mémoire). Le tableau tient sur l'écran sans défiler sur le côté : rang sous le nom,
  correction sous la prime, titres sur deux lignes (essayé à 1440 et 1280 px de large).
- Déclaration : les captures reviennent après F5. Elles sont gardées dans le navigateur (une liste
  par semaine), jamais envoyées au site ; « Effacer les captures » les retire. Essayé : capture
  ajoutée, F5, 10 lignes sur 10 retrouvées ; effacée, F5, plus rien.
- Tour visuel (suite) : Classements (choix de la semaine lisible en entier), Statistiques (chiffres
  du mois, légende et bandeau agrandis, « SALES » devient « 7 JOURS »), Recrutements (message quand
  le registre est vide).
- Tour visuel : le menu de gauche défile quand l'écran est bas (Le Conseil des Accès n'est plus
  coupé) et garde la page ouverte en vue ; liens plus serrés sur les petits écrans. Conseil des
  Accès : le cadre « Les autorisations du domaine » a ses marges, textes et infos des comptes en
  16 px. Petits textes (heures du Journal, pagination, compteurs de grades, rôle de Mon Registre)
  agrandis ; titre de la fiche de compta dans le style des autres cadres ; bouton flottant
  « Enregistrer les réglages » avec une ombre. Noms classés naturellement (Test 2 avant Test 10).
- Déclaration : « Copier la preuve N » dans chaque onglet. Le site de la DOT ne prend les images
  qu'une case à la fois : le bouton copie la preuve de la ligne en cours (surlignée dans le tableau)
  puis passe à la suivante, dans l'ordre de « Tout copier ». Ligne sans capture : « passer ».
- Preuves de la Déclaration, après essai du propriétaire : fenêtre « Ajouter des captures » (Ctrl+V
  ou clic pour choisir une image) au lieu du collage sur toute la page ; preuve réduite à la ligne
  seule, sans retouche ; clic sur la preuve = agrandie dans la page ; « Tout copier » emporte aussi
  les images (tableau HTML) ; lecture plus tolérante (« $ » lu comme un chiffre, lettres mal lues,
  lignes coupées par les points du décor). Essai sur une vraie capture, en local : 10 lignes sur 10
  présentes retrouvées.
- Déclaration : **preuves en un Ctrl+V** (ADR 0010). Les captures du relevé du jeu se collent sur la
  page ; le navigateur les lit (rien n'est envoyé ni enregistré), retrouve chaque ligne du relevé et
  découpe sa preuve dans la vraie capture, sous les titres des colonnes, à copier ou télécharger
  (colonne « Preuve »). Le Contrôle liste les lignes absentes des captures et inversement.
- Plus de traits blancs sur les tableaux : les gouttes d'eau du verre, dessinées pour un cadre large,
  étaient étirées sur toute la hauteur des grands cadres. Retirées des grands cadres (le verre reste),
  gardées à leurs proportions dans le menu de gauche et sur les cartes du tableau de bord.
- Employés classés par grade partout (Employés, Quotas & grades, Primes, fiche de compta et son
  « Tout copier ») : Patron, Co-Patron, DRH, RH, puis les grades des Réglages du plus haut au plus
  bas, puis les grades inconnus. À grade égal, l'ordre de la fiche du jeu est gardé.
- Déclaration : liste des entreprises du serveur (validée par le propriétaire,
  `server/staff/companies.ts`). Le nom d'une entreprise dans le libellé ou le log suffit à deviner la
  catégorie déductible : LTD, Globe Oil, Oil Roxwood → Essence ; Fast Food → Paniers repas (50 %) ;
  garages → Contrats Garage ; Farm → Achats produits Farm ; Bella Flora → Matière première ;
  Équipe G6 → Formation Gruppe 6 ; Safeguard → Police d'assurance. Night, Artistique et Service :
  choix à la main, retenu ensuite.
- Fiche de compta plus belle : montants alignés à droite, montants à zéro en gris, nom en gras,
  fond uni sombre avec une ligne sur deux plus claire (plus de bandes de couleurs différentes sous
  les colonnes fixes), badges arrondis, colonne « À verser » teintée et en doré.
- Nouvelle page **Déclaration** (ADR 0009) : le relevé du compte entreprise collé est rangé dans les
  onglets du tableau de déclaration (Factures & encaissements, Dépenses déductibles « #1 », Retraits
  « #2 » ou sans #, Subventions & dons ; salaires à part), vérifié avec les logs du bot (sorties sans
  log, logs absents du relevé), catégorie déductible devinée et retenue après un choix, lignes
  déplaçables, retirées ou remises, « Tout copier » par onglet dans l'ordre du tableau. Les onglets
  de la Comptabilité et de la Déclaration partagent le même composant.
- Lisibilité de l'espace connecté : tableaux en 16 px et en clair (au lieu de 10 px ternes), titres de
  colonnes et badges en 13 px (au lieu de 7-8), notes en 16 px, boutons en 14 px, champs en 15-16 px ;
  plus aucun texte sous 12 px sur les 17 pages. Au survol, la photo du domaine ne passe plus devant
  les grands cadres (elle rendait les tableaux illisibles) ; l'effet reste sur les petites cartes.
  Fiche de compta : colonnes « Nom » et « À verser » fixes, le milieu défile sur le côté. Polices,
  couleurs du thème et cadres inchangés ; l'accueil public n'est pas touché (`styles/legibility.css`).
- Comptabilité : une partie à la fois, en onglets (Fiche de compta, Primes, Paie versée, Transferts,
  Factures, À vérifier s'il y a des logs non reconnus) avec le nombre de lignes de chacun ; les
  chiffres de la semaine restent en haut. L'onglet ouvert reste dans l'adresse (rechargement,
  changement de semaine) ; flèches du clavier entre les onglets.
- Tests : découpage des semaines (lundi 00:00 à Bruxelles, dimanche 23:59, semaine passée,
  future ou illisible, changements d'heure de mars et d'octobre).
- Doc : état du projet mis à jour (sauvegarde quotidienne active, chemins surveillés Coolify,
  ancien dossier supprimé, pas de serveur Discord de test).
- Employés : le compte Discord d'une recrue (ou un compte changé dans les logs) est vérifié par
  vinbot au passage suivant, plus seulement à son démarrage. Absent du serveur : vinbot le signale
  dans le ticket perso en mentionnant les rôles prévenus (réglage « Problème de compte Discord »,
  Patron…), et la page Employés affiche un bandeau avec la marche à suivre.
- Employés : un compte Discord corrigé à la main sur le site n'est plus remplacé par celui des logs
  du jeu (certains jouent avec un autre compte que celui du serveur). Vider le champ rend la main
  aux logs.
- Départs : vinbot retire ses rôles Discord au partant, sauf les rôles gardés (Citoyen) ; la fiche
  ne garde que les photos de la présentation (3 au plus) et plus de lien vers le ticket ; une étape
  ratée est signalée dans le salon d'alertes.
- Départs : vinbot poste aussi une fiche récap du partant (nom, ID en jeu, téléphone, RIB, photos
  relus dans son ticket ; valeurs devinées marquées « à vérifier ») dans le salon des fiches.
- Départs : quand un employé quitte l'entreprise (log du jeu) ou le serveur Discord de l'entreprise,
  vinbot le signale dans son ticket perso en mentionnant les rôles choisis (RH, DRH…) et déplace le
  ticket dans la catégorie des départs. Présence des employés sur le serveur relue au démarrage de
  vinbot (le badge « Absent du serveur » n'était plus à jour). vinbot range les tickets des
  catégories choisies par ordre alphabétique.
- Comptabilité : « Tout copier » suit les colonnes du tableau de paie (Salarié, Grade, Facture, Run,
  Vente, Salaires quart d'heures, CA total, Salaire, Prime, Total salaire), sans titres ni total ;
  CA total et Total salaire restent vides (calculés par le tableau).
- Primes : réglées par grade — prime fixe, par bouteille (runners), par recrutement (RH) et % de la
  colonne « Factures » de la fiche du jeu (vendeurs). Entière si le minimum est atteint, moitié à
  partir de 85 % (« Quota à 85 % · prime 50 % »), rien en dessous. Grades rangés du plus haut au plus
  bas, déplaçables avec des flèches. Les primes communes à tous les grades disparaissent.
- Grades : les réglages des grades et des primes ont leur propre page, « Réglages des grades »
  (propriétaire seul), avec le nombre d'employés de chaque grade, au lieu d'une petite fenêtre.
- Employés : la liste ne montre que les employés en poste ; les anciens s'affichent avec « Voir les
  anciens ».
- Comptabilité : la fiche de compta du jeu se colle sur la page ; le site y ajoute quota, prime,
  correction et montant à verser, ajoute les employés absents de la fiche et rend le tout à copier
  (« Tout copier », sans les heures). Primes réglables par grade (prime si quota fait, prime par
  recrutement pour les RH) ; chaque grade se nomme comme en jeu, avec son grade suivant ; le rôle
  Discord n'est plus obligatoire que pour les montées.
- Employés : un employé supprimé du site ne revient que par un nouveau log du jeu, jamais par la relecture
  de l'historique (faite une fois au démarrage du site quand la lecture change).
- Employés : le nom et le grade suivent toujours le log le plus récent (dates `seenAt`, `gradeAt`) ; un
  recrutement remet le grade à « Employé » ; « a été wipe et ne fait plus partie de l'entreprise »
  compte comme un départ ; textes mal encodés par le jeu réparés (« EmployÃƒÂ© »). Recalcul
  automatique des noms et grades au déploiement.
- Grades et compta : départ en cours de semaine = « Démission · 0 % », gardé dans la compta (qui liste
  désormais tous les employés de la semaine) ; grade en jeu corrigeable à la main ; droit « Valider
  les montées de grade » dans le Conseil des Accès ; plus de lecture horaire des membres Discord.
  vinbot envoie les logs dès qu'ils arrivent et reçoit les montées de grade aussitôt validées
  (demande ouverte, réponse immédiate ou au bout de 25 s).
- Historique : vinbot peut relire un salon depuis une date propre (`SITE_RECRUITMENT_START_DATE`) pour
  retrouver les grades donnés avant le 1er novembre ; le site ne laisse jamais un log ancien remplacer
  un grade, une embauche ou un départ plus récents. vinbot : correction d'un plantage au démarrage
  et test qui vérifie chaque fichier.
- Quotas : le grade de chaque employé vient de son grade en jeu (logs « Modification du grade »), relié
  au rôle Discord du même nom ; le rôle Discord ne sert plus que de secours. vinbot ne lit plus sur
  Discord que les employés sans grade connu, une fois par heure.
- Grades : les montées de grade sont faites par vinbot sur le serveur de l'entreprise (le bot Héritage
  n'y est pas). vinbot envoie les rôles de ce serveur et ceux des employés (route `/api/bot/game-staff`,
  table `GameRole`) ; les grades se choisissent parmi ces rôles. La synchronisation du serveur Héritage
  ne touche plus aux employés.
- Logs du jeu : « X a quitté l'entreprise » marque bien l'employé comme parti (il restait actif) ;
  les retraits du compte entreprise (« a retiré … Motif : … ») sont lus avec leur motif. La relecture
  de l'historique met aussi à jour la liste des employés.
- Dépôt : `nextjs` devient la branche principale ; la branche `main` de l'ancien site Python est
  supprimée de GitHub.
- Logs du jeu : les ventes arrivées avant que le vendeur soit connu sont rattachées dès qu'il apparaît ;
  lecture des salaires/primes versés et des factures d'entreprise ; les transcriptions de tickets du salon
  Recrutements sont rangées à part. Les logs déjà reçus sont relus automatiquement quand la lecture
  change. La Comptabilité montre la paie versée (total, liste, « déjà versé » par employé).
- vinbot a sa propre clé (`GAME_LOGS_API_TOKEN` sur le site), valable seulement pour l'envoi des logs
  du jeu : la clé du bot Héritage n'a pas à être recopiée ni partagée.
- Gestion des employés, étapes 2 à 5 (ADR 0008) : vinbot relaie les logs du jeu au site (Google
  Sheets inchangé) ; pages **Employés**, **Quotas & grades**, **Recrutements** et **Comptabilité** ;
  montée de grade validée sur le site, faite par le bot (rôles Discord) et annoncée dans un salon ;
  primes calculées (bouteilles, recrutements, quota fait, part des factures) et corrigeables ; grades
  des employés tirés de leurs rôles Discord.
- Gestion des employés, étape 1 (ADR 0008) : le site reçoit les logs du jeu relayés par vinbot
  (`/api/bot/game-logs` : ventes de vin, recrutements, grades, services, factures, transferts du
  compte entreprise), les classe sans rien perdre ni doubler et tient la liste des employés à jour.
  Tables `GameLog`, `Employee`, `BonusAdjustment`, incluses dans la sauvegarde quotidienne.
- Bot : les confirmations privées « ✅ » (machine lancée, heure corrigée, reset, choix ajouté ou
  retiré, rappels désactivés…) s'effacent seules après 20 secondes ; les erreurs restent affichées.
- Bot : après « Ajouter du sale » ou « Terminé », le menu privé de choix (employé, groupe, joueur
  qui récupère) est effacé au lieu de rester affiché.

## 2026-12-18

- Effets de verre repris du site actuel qui manquaient : gouttes qui glissent sur les cartes du
  tableau de bord et du lot de machines, reflet d'eau au survol des cartes et des dossiers. Les
  gouttes de l'accueil restent visibles même si l'appareil demande moins de mouvement (comme le site
  actuel) ; seul le mode léger les coupe.
- Ajouts : même reflet sur les cartes de Statistiques, Équipe et Tombola ; arrivée en fondu des blocs
  à chaque changement de page ; « Mode léger » placé en haut du tableau de bord.
- Sauvegarde quotidienne de toutes les données vers un dépôt GitHub privé (ADR 0007), bouton
  « Sauvegarder maintenant » dans le Conseil des Accès, restauration `pnpm db:restore` essayée sur
  une base neuve (toutes les tables identiques).
- Nouveau bot branché sur le site (ADR 0006) : panneaux Sales, Machines et Tombola avec les mêmes
  boutons et les mêmes fiches que le bot actuel ; les anciens messages restent utilisables. Chaque
  clic passe par le site, qui vérifie les droits de la personne et applique les mêmes règles que
  sur le site. Commandes `installer_sales`, `installer_machines`, `installer_tombola`,
  `installer_panneaux`.
- Fils d'annonce des dossiers, rappels des machines toutes les 15 minutes, classement de la semaine,
  journal des machines, alerte si un message public est supprimé, reset automatique du lundi,
  relais des journaux du coffre.
- Personnes et groupes des menus partagés par le site et le bot, modifiables depuis Discord.
- Base : salon de chaque dossier, rappels coupés et avis des machines.
- Script de reprise des réglages et liens du bot actuel (`scripts/import-old-bot.mjs`), essayé sur
  la copie locale : 69 dossiers reliés à leur salon, 45 fils d'annonce, 339 lots reliés.
- Réglages et liens du bot actuel appliqués à la base en ligne ; nouveau bot lancé dans Coolify.
- Trois lots du 16/12 que l'ancien bot n'avait pas pu transmettre au site (PC Linux en panne)
  repris dans la base en ligne : lot-s51-10 marqué récupéré, lots s51-11 et s51-12 ajoutés.
- Lots : chaque nouveau lot reçoit son nom comme avec le bot actuel (« lot-s51-13 » = 13e lot de
  la semaine 51).
- Rappels : seul le lot le plus récent est rappelé ; annuler la récupération d'un ancien lot ne
  le fait plus sonner.
- Bot : un rappel de machine n'est plus envoyé deux fois quand le passage suivant le redemande avant
  que le premier soit enregistré.

- Script de transfert du site actuel (`scripts/import-old-site.mjs`) : lit la sauvegarde en lecture
  seule et produit un fichier SQL à appliquer une fois. Essayé sur une base vide séparée : mêmes
  nombres que le site actuel (70 dossiers, 341 lots, 21 fiches de tombola, 294 logs du coffre,
  4 205 lignes du journal), toutes les pages s'ouvrent sans erreur. Le journal accepte les numéros
  négatifs des anciennes lignes.
- Données du site actuel transférées sur le site en ligne (base `heritage-db`), nombres vérifiés.
- Connexion Discord sur le nouveau site (mêmes adresses `/auth/start` et `/auth/callback` que le
  site actuel), rôle Employé obligatoire sauf pour l'Administrateur Suprême.
- Sessions de 30 jours en base (empreinte du jeton seulement), prolongées à l'usage ; déconnexion.
- Droits : rôle prioritaire (le plus haut), pages permises seulement s'il fait partie des rôles du
  domaine ; Classements suit Statistiques ; Conseil des Accès réservé au propriétaire.
- Connexion par code d'accès, codes au même format que le site actuel (repris tels quels plus tard),
  essais limités.
- Journal : connexions, refus, déconnexions et accès coupés.
- Apparence du site actuel reprise à l'identique : ses feuilles de style et images sont copiées
  telles quelles (`src/styles/heritage/`), et l'accueil, le menu, la barre du haut et le bandeau
  ont le même HTML. Animations reprises : entrée de l'accueil, gouttes sur le verre, reflet d'eau
  au survol, goutte au clic des boutons, reflet du menu.
- Améliorations : polices servies par le site (plus d'appel à Google), aucun flash au chargement,
  animations coupées si l'appareil demande moins de mouvement, horloge qui ne tremble plus,
  recherche des pages, panneaux fermés par Échap ou un clic à côté, une adresse par page
  (`/app/sales`…) pour les favoris et le retour arrière.
- Pages du domaine sur le nouveau site, avec le même HTML que le site actuel : Tableau de bord,
  Blanchiments, Machines, Tombola, Historique (export CSV), Statistiques (reprise du total de
  l'entreprise par le propriétaire), Classements, Journal permanent, Logs du coffre, Équipe et
  Mon Registre (photo recadrée à 512 px et gardée en base, nom libre pour les accès par code).
- Règles métier reprises du site et du bot actuels : progression automatique des dossiers par les
  lots récupérés, parts 15/80/5, lots de 5 machines, tombola jusqu'à 50 véhicules.
- Chaque opération est enregistrée une seule fois (clé d'envoi), écrite au journal, transmise au bot
  pour Discord, puis les pages ouvertes se mettent à jour toutes seules.
- Conseil des Accès : rôles du domaine, droits par page, ordre du menu, accès par pseudo et code
  (code montré une seule fois, nouveau code, suppression), révocation et réactivation ; chaque
  changement va au journal permanent avec ses valeurs avant/après.

## 2026-12-17

- Plan validé par le propriétaire ; le bot est réécrit en TypeScript dans ce projet (décision 0005,
  qui remplace 0002). Décisions 0001, 0003 et 0004 acceptées.
- Inventaire du bot Python ajouté au plan ; phases revues (site et bot avancent ensemble).
- Base PostgreSQL (Prisma) : membres, rôles Discord, droits, accès par code, sessions, réglages,
  idempotence et journal permanent protégé par la base.
- Contrats Zod partagés et squelette du nouveau bot : synchronisation des rôles et des membres.
- Routes `/api/bot/roles` et `/api/bot/members` ; accès coupé à qui quitte le serveur ou perd le rôle
  Employé, sauf l'Administrateur Suprême.
- Retrait de la signature HMAC du bot Python, devenue inutile.

## 2026-12-16

- Création du projet sur le modèle de Carter Family (pnpm, Turborepo, Next.js 16, React 19, TypeScript).
- Inventaire du site actuel et plan de migration ([PLAN.md](PLAN.md)).
- Signature des échanges avec le bot Python, compatible avec le site actuel et prouvée par des tests.
- Décisions 0001 à 0004.
- Projet envoyé dans la branche `nextjs` du dépôt `Dojojo1/Vigneron-B` ; plan de branches et
  organisation des dossiers dans le README.
