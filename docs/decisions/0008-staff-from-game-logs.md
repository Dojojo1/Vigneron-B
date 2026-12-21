# 0008 — Gestion des employés depuis les logs du jeu

Statut : acceptée (2026-12-19).

## Contexte

Le propriétaire veut suivre ses employés sans saisie : quota de bouteilles de la semaine, montées de
grade, recrutements (qui a recruté qui), heures de service, factures des vendeurs, transferts du
compte entreprise avec leur raison, et primes. Le jeu publie tout cela dans des salons Discord de son
serveur, que vinbot (« Quota-Automatique ») lit déjà pour les ventes de vin et le coffre. Les
employés n'ont pas accès au site : ils consultent le Google Sheets tenu par vinbot.

## Décision

- **vinbot relaie, le site décide.** vinbot garde son écriture dans le Google Sheets (ventes, top 5,
  remise à zéro du lundi) et envoie **en plus** chaque ligne lue au site, telle quelle (titre, texte,
  champs, date), par `POST /api/bot/game-logs` avec la clé de service. Une panne d'un côté ne bloque
  pas l'autre.
- **Une table de logs typée** (`GameLog`) plutôt qu'une table par sorte : le texte d'origine est
  gardé, le site en tire le type (vente, embauche, grade, départ, service, facture, transfert),
  l'auteur, la cible, les montants. Une ligne inconnue reste « unknown » et visible. Une ligne déjà
  reçue (`messageId:rang`) est ignorée : vinbot peut renvoyer un lot sans rien doubler.
- **Employés** (`Employee`) connus par leur ID en jeu, créés et complétés par les logs : l'ID Discord
  est présent dans les logs de recrutement et de service ; une vente de vin, qui ne donne que le nom,
  retrouve son vendeur par le nom (sans accents ni casse). Le propriétaire complète à la main ce qui
  manque, une fois.
- **Règles réglables** dans le réglage `staffRules`, validé par `staffRulesSchema` : grades du plus
  haut au plus bas, chacun avec son nom en jeu (comparé lettres seules), son rôle Discord
  (facultatif, requis pour une montée), son quota minimum, son palier, le grade suivant et ses
  primes : fixe, par bouteille, par recrutement, et % de la colonne « Factures » de la fiche du jeu.
  Prime entière si le minimum est atteint, moitié à partir de 85 %, rien en dessous ni pour un
  départ. Recrue du jeudi ou après (jeudi 00:00 à Bruxelles) : quota non exigé, prime entière
  si elle s'est mise en service, sinon rien (2026-12-19). Plus le salon d'annonce. Corrections de prime par semaine dans `BonusAdjustment`.
- **Fiche de compta du jeu** : collée sur la page Comptabilité (réglage `accountingSheet:<semaine>`,
  sans les heures). Le site y ajoute quota, prime, correction et montant à verser, ajoute à la fin les
  employés absents de la fiche, et rend le tout à copier dans l'ordre du tableau de paie du propriétaire (Salarié, Grade, Facture,
  Run, Vente, Salaires quart d'heures, CA total, Salaire, Prime, Total salaire ; les colonnes
  calculées par ce tableau restent vides). « Salaire » = salaire fixe du grade, réglé dans Réglages
  des grades (2026-12-19) : la « Part employé » de la fiche est l'argent reçu en poche dans le jeu,
  affichée pour mémoire mais jamais copiée. Le grade retenu est celui de la fiche ; rang vide
  (parti) : pas de salaire. « À verser » = salaire + prime. Rang « - » sur la fiche : démission à 0 %
  (ni prime ni salaire). Les versements se font à la main dans le jeu, depuis l'onglet « À verser »
  (seulement les montants non nuls) : un clic copie le nom ou le montant, une case « Versé » par
  ligne est gardée sur le site
  (réglage `accountingPaid:<semaine>`, repère : ID en jeu, sinon le nom). Les
  salaires automatiques du jeu (au quart d'heure de service) viennent de cette fiche : les logs ne
  les donnent pas.
- **Toujours le plus récent** : nom, compte Discord et grade viennent du log le plus récent (dates
  `seenAt` et `gradeAt`) ; un recrutement remet le grade à « Employé ». Un wipe compte comme un
  départ.
- **Grade d'un employé** : son grade en jeu (logs « Modification du grade »), relié au rôle Discord
  du même nom (lettres seules, sans accents ni casse) ; inconnu sinon, corrigeable à la main sur la
  page Employés. Aucun membre du serveur n'est lu régulièrement.
- **Semaine** : du lundi minuit au dimanche minuit (Bruxelles). Un employé parti pendant la semaine
  est « Démission · 0 % » : gardé dans la compta, sans prime ni montée.
- **Montée de grade** : proposée par le site, validée d'un clic par le propriétaire ou un rôle ayant
  le droit « Valider les montées de grade » (Conseil des Accès), inscrite au journal permanent, puis
  exécutée par **vinbot** sur le serveur de l'entreprise (le bot Héritage n'y est pas) et annoncée
  dans le salon réglé. vinbot garde une demande ouverte vers `/api/bot/game-staff` (même clé que les
  logs) ; le site y répond dès la validation, sinon au bout de 25 s. Il y envoie aussi la liste des
  rôles du serveur (`GameRole`) au démarrage et quand un rôle change.
- **Départs signalés** : un départ de l'entreprise (log du jeu de moins de 48 h, employé en poste)
  ou du serveur de l'entreprise (vu par vinbot, employé en poste encore présent) crée une demande
  `staff-notice` ; vinbot poste dans le ticket perso (salon au nom de l'employé) en mentionnant les
  rôles réglés, poste une fiche récap dans le salon des fiches (nom, ID en jeu, téléphone, RIB et
  photos relus dans la présentation du ticket, sans IA : étiquettes, sinon format du jeu, marqué « à
  vérifier »), lui retire ses rôles sauf ceux gardés (Citoyen), puis déplace le ticket dans la
  catégorie des départs. Chaque étape est tentée même si une autre échoue ; un échec part dans le
  salon d'alertes de vinbot. Ticket introuvable : salon de
  secours, sinon erreur. Au démarrage de vinbot, le site lui donne les comptes des employés en poste
  et vinbot dit lesquels sont sur le serveur (lus un par un). vinbot range aussi par ordre
  alphabétique les tickets des catégories choisies.
- **Transcript puis suppression du ticket** (case « Départ de l'entreprise : poster le transcript »,
  réglage `departures.deleteTicket` + `transcriptChannelId`) : au départ de l'entreprise seulement,
  vinbot lit tout le ticket, poste dans le salon des transcripts une ligne et un fichier HTML
  autonome (aucun script extérieur ; serveur, salon, propriétaire, participants et pièces jointes en
  tête ; photos incluses jusqu'à 7 Mo), renvoie toutes les pièces jointes (8 Mo au plus chacune) avec la
  fiche dans le salon des fiches, puis supprime le ticket. Le ticket est gardé (message, déplacement)
  si le transcript échoue ou si rien ne montre qu'il est à l'employé (permission ou message de son
  compte). vinbot ne peut pas cliquer les boutons de Ticket Tool : Discord l'interdit aux bots. Un
  nouvel essai du site ne refait que les étapes ratées (pas de seconde fiche). Pour un ancien
  employé, la page Employés crée la même demande à la main (`queueTicketArchive`, ticket supprimé
  d'office, une seule demande en attente par personne). Pour une catégorie entière d'anciens
  tickets, la demande `ticket-sweep` (`queueTicketSweep`) fait la même chose ticket par ticket ; le
  propriétaire est le membre qui a une permission à son nom sur le salon, sinon le premier humain
  qui y a écrit. Catégories des tickets des grades refusées ; salons de travail (fiches,
  transcripts, secours, annonces de grade) toujours exclus (`keepChannelIds`).
- **Logs** : vinbot les envoie dès qu'un message arrive dans un salon suivi, avec un tour de sécurité
  toutes les 5 minutes.

## Conséquences

- Les données réelles (liste des employés, logs) restent dans la base, sauvegardée chaque jour
  (ADR 0007) ; jamais dans le dépôt public.
- Un nouveau format de log du jeu n'est pas perdu : il apparaît « à vérifier » jusqu'à ce que le
  lecteur (`apps/website/src/server/staff/parse.ts`) l'apprenne, puis les anciennes lignes peuvent
  être relues.
