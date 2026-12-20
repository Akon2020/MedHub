# Walkthrough MedHub

Ce document retrace **tout ce qui a été réalisé** sur MedHub depuis le premier commit : choix, code, tests, documentation, décisions, écarts et points ouverts. Il se lit de haut en bas comme une visite guidée du dépôt. Pour installer et lancer le projet, voir `guide.md` ; pour l'état courant et les décisions en attente, voir `docs/avancement.md` ; pour les règles du projet, voir `AGENTS.md` et `docs/`.

Dernière mise à jour : 20/12/2026, branche `develop`.

---

## Sommaire

1. Contexte et consignes du porteur du projet
2. Chronologie des travaux
3. Environnement de développement constaté
4. Vue d'ensemble du dépôt
5. `packages/shared` : briques communes
6. `packages/domain` : règles métier pures
7. `packages/sync` : protocole et moteurs de synchronisation
8. `packages/db` : base PostgreSQL, sécurité et migrations
9. `packages/local-db` : base locale chiffrée du navigateur
10. Paquets réservés : `conventions`, `forms`, `config`
11. `apps/web` : application Next.js
12. Identité visuelle et thème sombre
13. Sécurité de connexion (S4) : 2FA, limitation de débit, règles d'IP, CSP
14. `apps/worker` : tâches de fond
15. Infrastructure, déploiement et intégration continue
16. Tests et résultats
17. Documentation produite et mise à jour
18. Décisions prises et écarts par rapport à `docs/`
19. Points ouverts, risques et décisions attendues
20. Suite du plan de développement

---

## 1. Contexte et consignes du porteur du projet

MedHub est un système d'information de santé web, multi-structures, vendu en SaaS et conçu **local-first** : chaque poste continue de fonctionner sans réseau et se synchronise au retour de la connexion. Marché initial : République démocratique du Congo, français par défaut, anglais en seconde langue, devises USD et CDF. Hébergement v1 sur cPanel (Node.js via Passenger, PostgreSQL).

Consignes reçues et appliquées pendant les sessions :

| Consigne | Application |
| --- | --- |
| Lire `AGENTS.md` (copie des règles du projet) puis suivre `docs/` | Fait au début de chaque session ; ordre de priorité respecté |
| Style visuel des maquettes « Meditech » fournies et palette `.aco` (`#f3f8f9`, `#b4dadd`, `#a9c1ba`, `#6aafba`, `#0d1d1d`, `#425658`, `#677183`) | Identité teal, voir section 12 |
| Teal partout, effets de verre seulement sur les pages publiques et la connexion | Écrans opérationnels sobres, `.glass` réservé au public |
| Produire `guide.md` à la racine (lancement, intégration, variables, commandes) | Fait et tenu à jour |
| Commit et push réguliers sur `develop` avec messages explicites | Conventional Commits, push après chaque tranche |
| **Aucune trace de l'assistant ni de son éditeur dans les commits** | Aucun `Co-Authored-By`, aucun nom d'outil ; un message ancien a été réécrit (voir section 2) |
| Pas de tiret long dans les contenus générés | Respecté dans le code, la documentation et les messages |
| Base PostgreSQL locale fournie par le porteur | Rôle applicatif `medhub_app` non superutilisateur, secrets uniquement dans `.env.local` (jamais commité) |
| Périmètre de la première session : système visuel, coquille `/app`, page publique, page de connexion, prototype de synchronisation | Livré |
| « Poursuis avec la prochaine étape » (30/10/2026) | Banc Playwright à deux navigateurs, puis S4 et thème sombre |
| Créer ce `walkthrough.md` et ajouter le thème sombre à toute l'application | Ce document ; thème sombre en section 12 |

---

## 2. Chronologie des travaux

| Commit | Date | Contenu |
| --- | --- | --- |
| `ef82382` | 29/10/2026 | Squelette initial Create Next App (point de départ du dépôt) |
| `5fe3a7a` | 29/10/2026 | Premier commit du porteur du projet |
| `59e8202` | 29/10/2026 | `AGENTS.md` : règles du projet. Message réécrit à la demande du porteur (`git filter-branch` puis `push --force-with-lease`, contenu identique) pour ne citer aucun outil |
| `1882e34` | 29/10/2026 | `feat(sync)` : fondations du monorepo et prototype de synchronisation hors connexion |
| `12c92ab` | 29/10/2026 | `feat(db)` : schéma PostgreSQL, RLS forcée, contextes de structure, suite d'isolation |
| `9303633` | 29/10/2026 | `feat(local-db)` : IndexedDB chiffrée, déverrouillage par PIN, recherche hors connexion hachée |
| `374fb1e` | 29/10/2026 | `feat(web)` : application Next.js au design MedHub, connexion, activation du poste, coquille hors connexion |
| `fc33faf` | 29/10/2026 | `feat(worker)` : file de jobs pilotée par cron |
| `c89891a` | 29/10/2026 | `test(sync)` : rejeu du banc de coupures à deux postes contre PostgreSQL |
| `27fe30b` | 29/10/2026 | `chore(infra)` : CI, archive de version, scripts cPanel, outillage |
| `68f2e0c` | 29/10/2026 | `docs` : `guide.md`, journal d'avancement, identité teal |
| `71517a7` | 30/10/2026 | `test(e2e)` : banc Playwright à deux navigateurs sur build de production |
| `829036a` | 30/10/2026 | `docs` : résultats du banc et points ouverts de J0 |
| `3040626` | 30/10/2026 | `feat(web)` : thème sombre sur toute l'application |
| `65c6e36` | 30/10/2026 | `feat(core)` : 2FA TOTP, codes de secours, limitation de débit, règles d'IP, événements de sécurité, CSP à nonce, écran « Mon compte », mesure de la durée des requêtes (S4, première partie) |
| `3a832e5` | 30/10/2026 | `docs` : ce document, avancement S4, guide |
| `74fb052` et précédent | 30/10/2026 | S4, seconde partie : organisation (structure, sites, services), confirmation par second facteur (step-up) avec rotation de session, détection des connexions inhabituelles, journal de sécurité de la structure |
| `5bffff0` et précédent | 30/10/2026 | `feat(core)` : jetons hors connexion et de licence signés Ed25519, retrait et perte d'appareil, effacement à distance (S5) |
| `11c8420` | 30/10/2026 | `feat(core)` : configuration versionnée (`config_entry`, brouillon, publication, archivage, restauration), réglages de sécurité des postes appliqués hors connexion (S5) |
| `57b129c` | 30/10/2026 | `feat(core)` : gestion des utilisateurs (création avec mot de passe temporaire, profil et rôles, désactivation, réinitialisation du mot de passe et de la 2FA, déverrouillage, dernier administrateur protégé), politique de mot de passe, changement à la première connexion et depuis « Mon compte » |
| `e49e687` | 30/10/2026 | `feat(core)` : éditeur de rôles (grille ressource et action avec périmètre, duplication, retour au modèle, rôle privilégié et 2FA automatiques, dernier administrateur protégé), libellés des nouveaux événements de sécurité |
| `e43ca85` | 30/10/2026 | `feat(core)` : référentiels (listes de choix avec import CSV vérifié, devises, unités UCUM, 26 provinces, import plateforme des zones administratives, copie locale sur les postes, province des adresses en liste) |
| `33951e8` | 30/10/2026 | `feat(web)` : traduction anglaise complète vérifiée par test (parité, ICU, couverture des clés), langue du compte appliquée à la connexion et enregistrée depuis l'application |
| `267beb8` | 31/10/2026 | `feat(core)` : diagnostic (horloge, accès hors connexion, licence, rechargement des catalogues, journal chiffré pour le support) et base de formation (copie de la structure, patients fictifs, réinitialisation par archivage) |
| `0f1d6b2` | 31/10/2026 | `feat(pat)` : score de doublon partagé, alerte avant création sur le poste, détection en tâche de fond après synchronisation, file des doublons avec paire écartée |
| `3f8ce3a` | 31/10/2026 | `feat(pat)` : fusion supervisée et réversible (dossier conservé, valeurs choisies, instantané, annulation), redirection et constantes rattachées sur les postes |
| `8156924` | 01/11/2026 | `feat(pat)` : identité complète modifiable hors connexion, historique champ par champ, revue des conflits de modification, partie démographique du scénario P2 |
| `fc88f2c` | 01/11/2026 | `feat(pat)` : recherche serveur avec `pg_trgm` ou repli, index conditionnel, section « Sur le serveur » et ouverture d'un patient absent du poste |
| `9065901` | 01/11/2026 | `feat(pat)` : carte patient en PDF avec QR opaque, imprimée sur le poste, nouvelle carte en cas de perte, ouverture de la fiche par le jeton scanné ; CSP adaptée à la génération de PDF |
| `8086814` | 01/11/2026 | `feat(pat)` : patients provisoires (inconnu, nouveau-né), identification, signalement manuel d'un doublon, déclaration et retrait du décès, actes cliniques refusés après le décès |
| `4347c73` | 01/11/2026 | `feat(pat)` : sensibilité des dossiers (commande dédiée, niveau par rôle, retrait des postes, recherche et lecture refusées) |
| `fae2ce9` | 01/11/2026 | `feat(sync)` : favoris et périmètre de synchronisation par structure et par rôle (retrait et arrivée complète des patients, épinglage depuis la recherche serveur) |
| `3d8656d` | 01/11/2026 | `docs(pat)` : S6 terminée, scénario Playwright (inconnu identifié, décès), documents alignés |
| `629dcb7` | 02/11/2026 | `feat(rdv)` : files d'attente, types de rendez-vous et agendas (réglages en ligne, copie sur les postes, données de démonstration) |
| `38d90c2` | 02/11/2026 | `feat(rdv)` : visites et tickets hors connexion, transitions « premier arrivé gagne », écran des files et écran d'appel |
| `1bf01af` | 02/11/2026 | `feat(rdv)` : triage avec orientation vers une autre file |
| `5b89e37` | 02/11/2026 | `feat(rdv)` : rendez-vous (créneaux dans le fuseau de la structure, surréservation, conflit tranché à l'arrivée au serveur, agenda du jour) |
| `de43d21` | 02/11/2026 | `feat(rdv)` : visites et rendez-vous dans le périmètre de synchronisation, copie des catalogues chiffrée sur les postes |
| `933776d` | 02/11/2026 | `docs(rdv)` : S7 dans les documents |
| `7b432e0` | 02/11/2026 | `feat(dpi)` : allergies, antécédents, problèmes (union, retrait avec motif), index chronologique `clinical_event`, journal des ouvertures de dossier hors connexion |
| `8b21478` | 02/11/2026 | `feat(dpi)` : réglages des constantes, tendances, IMC, surface corporelle, NEWS2, courbe de chaque constante |
| `eb2154f` | 02/11/2026 | `feat(dpi)` : accès d'urgence hors connexion, dossiers sensibles verrouillés sur le poste, tableau de revue, journal des accès |
| `8f38822` | 02/11/2026 | `feat(dpi)` : programmes chroniques et liste d'appels des perdus de vue |
| `8b147ad` | 05/11/2026 | `feat(dpi)` : courbes de croissance OMS (tables officielles), Z-scores et alertes de malnutrition |

---

## 3. Environnement de développement constaté

- Windows 11 Pro, Node.js 26.3, pnpm 12.11, PostgreSQL 18.6 local **sans Docker** (Docker absent du poste ; `infra/docker` reste fourni).
- Bases `medhub_dev` (développement) et `medhub_test` (tests d'intégration et d'isolation), rôle `medhub_app` non superutilisateur (un superutilisateur contournerait la RLS), extensions `pg_trgm` et `unaccent` disponibles.
- La CI utilise Node.js 22 et PostgreSQL 16, conformément à la cible cPanel.
- Chromium installé pour Playwright (`pnpm --filter @medhub/web exec playwright install chromium`).

---

## 4. Vue d'ensemble du dépôt

```
MedHub/
├── AGENTS.md              Règles du projet
├── guide.md               Installation, lancement, variables, commandes, déploiement, dépannage
├── walkthrough.md         Ce document
├── docs/                  Spécifications (00 à 13, modules, glossaire, avancement)
├── apps/
│   ├── web/               Next.js 16 : interface + API REST, service worker, tests Playwright
│   └── worker/            Tick cron de la file de jobs (bundle unique tsup)
├── packages/
│   ├── shared/            UUID v7, HLC, argent, erreurs, énumérations, modules, permissions
│   ├── domain/            Commandes métier et règles pures (patients, constantes, stock, numérotation)
│   ├── sync/              Protocole, signature, moteurs client et serveur, bancs de test
│   ├── db/                Schéma Drizzle, migrations, RLS, triggers, audit, jobs, sécurité, seeds
│   ├── local-db/          IndexedDB chiffrée (Dexie), PIN, récupération, index hachés
│   ├── conventions/       Moteur de conventions pur et versionné, simulateur (S11)
│   ├── forms/             Formulaires cliniques configurables (S9)
│   └── config/            tsconfig, ESLint, Prettier partagés
├── infra/
│   ├── cpanel/            deploy, migrate, rollback, backup, cron, .htaccess, résultats de checklist
│   ├── docker/            PostgreSQL de développement (docker compose)
│   └── scripts/           dev, release, generate-keys
└── .github/workflows/ci.yml
```

Outillage commun : pnpm workspaces et Turborepo (`build`, `test`, `lint`, `typecheck`), TypeScript 6.0.3 en mode `strict` avec `noUncheckedIndexedAccess`, ESLint 9.39 avec règles de frontières entre modules, Prettier, Vitest 5, fast-check, Playwright 1.64. Toutes les dépendances sont épinglées.

Commandes racine (détail dans `guide.md` section 5) : `dev`, `build`, `typecheck`, `lint`, `format`, `test`, `test:props`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed`, `db:test-isolation`, `worker:tick`, `release`, `keys:generate`.

---

## 5. `packages/shared` : briques communes

Code pur, sans Node.js, DOM ni Dexie, utilisé à l'identique par le client et le serveur.

- `uuid.ts` : `uuidv7()`, `isUuid`, `isUuidV7`. Tous les identifiants et `opId` sont des UUID v7.
- `clock.ts` : horloge injectable (`systemClock`, `ManualClock` pour les tests), `toIso`.
- `hlc.ts` : horloge logique hybride (`formatHlc`, `parseHlc`, `compareHlc`) pour ordonner les écritures entre postes.
- `canonical-json.ts` : sérialisation canonique (clés triées), base des signatures et du chaînage d'audit.
- `money.ts` : argent en **entiers d'unités mineures** avec code ISO 4217 (`money`, `addMoney`, `subtractMoney`, `sumMoney`, `allocateMoney` sans perte de centime, `convertMoney` à taux décimal, `formatMoney`), schémas Zod. Aucun flottant.
- `errors.ts` : codes d'erreur stables (`AUTH_*`, `SYNC_*`, `PAT_*`, `DPI_*`, `PHAR_*`, `CSRF_ORIGIN_MISMATCH`, `RATE_LIMITED`, et depuis S4 `AUTH_MFA_INVALID`, `AUTH_MFA_CHALLENGE_EXPIRED`, `AUTH_MFA_NOT_ENROLLED`, `AUTH_MFA_ALREADY_ENABLED`, `AUTH_MFA_REQUIRED_BY_ROLE`, `IP_BLOCKED`), classe `AppError`. L'interface traduit le code ; aucun message ne contient de donnée personnelle.
- `enums.ts` : types de structure, statuts, types d'appareil, sexes, sensibilité du dossier, statuts cliniques, statuts d'opération, stratégies de conflit, statuts de job, mouvements de stock, codes de constantes.
- `modules.ts` : manifeste des modules (MVP, phase 2, phase 3) avec dépendances (`missingDependencies`).
- `permissions.ts` : catalogue de 68 permissions et rôles modèles (administrateur de structure et direction **privilégiés avec 2FA obligatoire**, accueil, infirmier, médecin, laboratoire, pharmacie, caisse). Permission `device:register` ajoutée.
- `tenant-code.ts` : format et normalisation du code de structure (`HOP-KIN-0042`).

---

## 6. `packages/domain` : règles métier pures

- `commands.ts` : registre des entités et des commandes synchronisées : `patient.register`, `patient.update`, `vital_sign.record` (permission `vital_sign:create`), `stock_movement.record`. Chaque commande a un schéma Zod, une permission, une stratégie de conflit et une fonction d'application.
- `pat/search.ts` : normalisation (accents, casse), clé phonétique adaptée aux noms congolais, trigrammes pour la recherche floue.
- `pat/commands.ts`, `pat/age.ts` : enregistrement rapide, âge exact ou estimé.
- `pat/commands.ts` (S6, démographie) : adresse structurée (même forme que les sites), profession, état civil (liste générique), nationalité, langue, noms du père et de la mère, personne à contacter, dans l'enregistrement et dans `patient.update` (champs fusionnables) ; les noms des parents entrent dans le texte de recherche.
- `pat/card.ts` (S6) : jeton de carte opaque (`MHC1-` et 20 caractères d'un alphabet de 32, soit 100 bits fournis par l'appelant), lecture tolérante d'une saisie de douchette ; `parsePatientQuery` reconnaît un jeton et fait alors une recherche exacte.
- `pat/search.ts` (S6) : `parsePatientQuery` sépare d'une recherche les mots, l'année de naissance, un téléphone (même saisi en groupes, « +243 991 234 567 ») et un numéro de dossier.
- `pat/merge.ts` (S6) : champs fusionnables (nom, postnom, prénom, sexe, naissance avec son indicateur d'estimation, téléphone), valeurs reprises de l'autre dossier, restauration à l'annulation sans écraser une valeur modifiée depuis, fermeture transitive des fusions (chronologie) et dossier cible d'un ancien identifiant.
- `pat/duplicate-score.ts` (S6) : score de doublon de `docs/modules/pat.md` (prononciation identique +35, noms proches par trigrammes au-delà de 0,7 +20, même date de naissance exacte +25 ou même année +10, même téléphone +30, même père ou mère +15, sexe différent -40), normalisation des numéros congolais (+243), seuils par défaut 50 (alerte) et 60 (candidat). Le même calcul sert au poste et au serveur ; le scénario P3 donne 95.
- `dpi/vital-signs.ts` : plausibilité des constantes ; une valeur hors limites exige un motif (`DPI_VITAL_IMPLAUSIBLE`).
- `phar/stock.ts` : solde = somme des mouvements, alerte de stock négatif.
- `core/numbering.ts` : numérotation hors connexion sans collision (`{PREFIX}-{DEVICE}-{YY}-{SEQ:5}` par défaut, configurable).
- `core/organization.ts` (S4) : schémas Zod partagés du profil de structure (nom usuel, raison sociale, langue, devise USD ou CDF, fuseau Kinshasa ou Lubumbashi, contact, adresse congolaise : province, ville ou territoire, commune, quartier, avenue), des sites (code de 3 lettres immuable) et des services (code de 2 à 8 caractères, type clinique, technique, administratif, pharmacie, laboratoire ou caisse) ; règle « au moins un site actif » ; liste des champs réellement modifiés pour l'audit.
- `core/config-schemas.ts` (S5) : registre des réglages simples avec schéma Zod et valeur par défaut documentée (`security.offline_token_days` 14, `security.auto_lock_minutes` 5, `security.pin_max_attempts` 10, `security.step_up_minutes` 15, `security.password_min_length` 10), résolution des valeurs publiées (valeur invalide ramenée au défaut), part de configuration utile aux postes.
- `core/password-policy.ts` (S5) : longueur minimale de 10 (jamais abaissée par la configuration), 128 au plus, liste embarquée de mots de passe courants (comparaison sans casse, sans accents ni séparateurs, chiffres finaux ignorés), refus d'un mot de passe contenant le nom ou l'identifiant, aucune règle de composition.
- `core/users.ts` (S5) : schémas Zod de création et de modification d'un utilisateur (identifiant normalisé et définitif, au moins un rôle, 20 au plus, site et service principaux), calcul des rôles à ajouter et à clore.
- `core/roles.ts` (S5) : schémas de création (code normalisé, duplication) et de modification d'un rôle (permissions connues du catalogue, périmètre autorisé pour la ressource, aucune permission en double), rôle privilégié (modèle privilégié ou droit d'administration accordé), différences entre deux grilles (ajoutées, retirées, périmètre modifié), grille du rôle modèle.
- `core/reference.ts` (S5) : schémas des listes de choix et de leurs éléments (codes stables, doublons refusés), lecture d'un fichier CSV de liste (en-têtes français ou anglais, accents ignorés, ordre complété, rapport d'erreurs par ligne, 2 000 lignes au plus), lecture d'un fichier de zones administratives (parent connu et d'un niveau au-dessus, types par niveau), forme de la copie locale des référentiels (`CatalogSnapshot`).
- `core/training.ts` (S5) : code de la base de formation (`FOR` à la place du préfixe), générateur déterministe de 40 patients fictifs (noms courants combinés au hasard, dates de naissance dont certaines estimées, aucun numéro de téléphone, dossiers `FOR-AA-00001`).
- `core/license.ts` (S5) : « maintenant » jamais antérieur à la dernière heure serveur connue, état de l'accès hors connexion (valide, expire dans moins de 3 jours, expiré ; 14 jours par défaut, 30 au plus) et phase de licence (normale, retard, lecture seule, suspendue) calculée hors connexion à partir des dates du jeton.
- `core/sign-in-risk.ts` (S4) : signature d'appareil (navigateur et système) et détection des connexions inhabituelles (nouvel appareil, horaire éloigné de toutes les connexions habituelles dans le fuseau de la structure, à partir de 10 connexions d'historique). Utilisé par le serveur et par l'écran « Mon compte ».

---

## 7. `packages/sync` : protocole et moteurs de synchronisation

- `protocol.ts` : types et schémas des opérations (`opId`, commande, entité, charge utile, HLC, horodatage client, version de schéma, dépendances, signature). Limites : 200 opérations ou 512 Kio par envoi, 500 lignes par lecture, fenêtre de rattrapage de 500 numéros de séquence ou 2 minutes.
- `signing.ts` : signature Ed25519 de chaque opération par la clé de l'appareil (`@noble/curves`), vérifiée par le serveur.
- `reducers.ts` : application des commandes sur l'état local et serveur.
- `server/engine.ts` (`processPush`) : application **idempotente** (clé primaire `op_log.op_id`, `DuplicateOperationError` absorbée). Stratégies :
  - `field_merge` : fusion champ par champ à la dernière HLC, conflit enregistré sur champ sensible ;
  - `append_only` : une correction crée une nouvelle ligne et marque l'ancienne `superseded` ;
  - `movements` : ajout de mouvements, avertissement en cas de stock négatif ;
  - dépendances (`dependsOn`) : une opération dont la dépendance est rejetée est rejetée (`DEPENDENCY_REJECTED`).
- `server/pull.ts` (`processPull`) : lecture par curseur `change_log.seq` avec fenêtre de rattrapage pour les transactions validées en retard, filtrée par permission de lecture.
- `client/engine.ts` (`SyncClient`) : outbox locale, envoi par lots, rejeu en cas de réponse perdue, rebasage des opérations en attente après une modification distante ; les erreurs de transport remontent telles quelles.
- `tokens.ts` (S5) : JWS compact EdDSA (`signToken`, `verifyToken` avec plusieurs `kid` pour la rotation), jetons hors connexion (`sub`, `tid`, `did`, empreinte des permissions, `iat`, `exp`) et de licence (`plan`, `modules`, `limits`, `state`, `validUntil`, `graceAt`, `readOnlyAt`, `suspendAt`), empreinte SHA-256 des permissions.
- `testing.ts` : magasins en mémoire (`MemoryServerStore`, `MemoryClientStore`) pour les bancs.
- Tests : `prototype.props.test.ts` (500 opérations, deux postes, coupures aléatoires, propriété vérifiée sur 15 graines), `engine.test.ts`, `harness.ts`.

---

## 8. `packages/db` : base PostgreSQL, sécurité et migrations

### 8.1 Schéma (56 tables)

| Domaine | Tables |
| --- | --- |
| Référentiels (S5) | `currency`, `unit`, `admin_area` (plateforme, sans `tenant_id`), `choice_list`, `choice_item` (par structure) |
| Plateforme et organisation | `tenant`, `site`, `department` (S4), `config_entry` (S5, configuration versionnée), `person_global` (point d'accroche du dossier partagé phase 2), `permission` (catalogue), `platform_audit_log` |
| Identité | `user_account` (dont, depuis S4, `mfa_secret_enc`, `mfa_enabled_at`, `mfa_last_step`), `role`, `role_permission`, `user_role`, `session` (dont, depuis S4, `mfa_verified_at` et `rotated_from`), `mfa_recovery_code` (S4) |
| Traçabilité | `audit_log` (chaîné par hachage), `data_access_log` |
| Appareils et numérotation | `device` (dont, depuis S5, `revoked_at`, `revoked_by`, `allow_final_push`), `number_series` |
| Clinique | `patient` (avec `field_meta` pour la fusion par champ), `vital_sign` |
| Stock | `stock_movement` |
| Synchronisation | `op_log`, `change_log`, `sync_conflict` |
| Tâches de fond | `job`, `job_schedule`, `job_tick` |
| Sécurité de la plateforme (S4) | `rate_limit`, `ip_rule`, `security_event` |

Colonnes communes, index composites commençant par `tenant_id`, contraintes `check` sur les statuts. Détail des choix dans `docs/04-modele-donnees.md` et `docs/avancement.md`.

### 8.2 Isolation des structures

- `rls.ts` (`ensureRls`) : après chaque migration, **toute** table possédant `tenant_id` (sauf `job`) reçoit `ENABLE` et `FORCE ROW LEVEL SECURITY`, la politique `tenant_isolation` (`tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`) et la politique `platform_scope` en lecture seule. Aucune table ne peut être oubliée. 19 tables protégées aujourd'hui.
- Les tables de plateforme de S4 (`rate_limit`, `ip_rule`, `security_event`) n'ont volontairement pas de colonne `tenant_id` (elles protègent la plateforme avant qu'une structure soit connue) ; elles utilisent `target_tenant_id`.
- `context.ts` : `withTenant` (transaction avec `set_config(..., true)` de la structure, de l'utilisateur et de l'appareil), `withPlatformScope` (lecture seule, réservée à `server/platform` et `sadm`), `withSystem` (tables de plateforme).

### 8.3 Ajout seul et immuabilité

`guards.ts` installe des triggers PostgreSQL : `DELETE` interdit sur `vital_sign`, `stock_movement`, `op_log`, `audit_log`, `change_log`, `data_access_log`, `platform_audit_log`, `security_event`, `patient` ; `UPDATE` interdit sur les journaux, les mouvements et `security_event` ; sur `vital_sign`, seules les métadonnées de remplacement peuvent changer ; sur `config_entry` (S5), seul un brouillon peut être modifié ou supprimé, une version publiée ne peut que passer à l'état archivé.

### 8.4 Audit chaîné

`audit.ts` : `hash = SHA-256(prev_hash || canonical_json(ligne))`, insertion sérialisée par structure avec `pg_advisory_xact_lock(hashtext(tenant_id))`, vérification de chaîne (`verifyAuditChain`) exécutée chaque nuit par le worker.

### 8.5 Autres modules

- `client.ts` : pool `pg` (10 connexions max par défaut, délai de connexion 10 s, `statement_timeout` 20 s).
- `jobs.ts` : `enqueue`, délais de reprise (1 min, 5 min, 30 min, 2 h, 12 h).
- `password.ts` (sous-chemin `@medhub/db/password`) : Argon2id via `@node-rs/argon2`, isolé pour que le worker n'embarque pas le module natif.
- `security.ts` (S4) : `consumeRateLimit` (compteur à fenêtre fixe en une seule requête `insert ... on conflict`, sûr entre plusieurs processus Passenger), `purgeRateLimits`, `recordSecurityEvent`.

### 8.6 Migrations et scripts

- `migrations/0000_init.sql` : schéma initial.
- `migrations/0001_s4_mfa_security.sql` : colonnes 2FA de `user_account`, tables `mfa_recovery_code`, `rate_limit`, `ip_rule`, `security_event` et leurs index.
- `src/search-index.ts` (S6) : index GIN trigrammes sur `patient.search_text`, créé par le script de migration seulement si `pg_trgm` est installé (message dans la sortie de `pnpm db:migrate`).
- `migrations/0011_s6_card.sql` : colonne `patient.card_token`, unique par structure quand elle est renseignée.
- `migrations/0010_s6_demographics.sql` : colonnes démographiques de `patient` et table `patient_field_history` (ajout seul, protégée contre la modification et la suppression), RLS forcée.
- `migrations/0009_s6_merge.sql` : table `patient_merge` (survivant, dossier fusionné, choix, instantanés des deux dossiers, valeurs appliquées, motif, état actif ou annulé), RLS forcée.
- `migrations/0008_s6_duplicates.sql` : table `duplicate_candidate` (paire ordonnée unique, score, raisons, état ouvert, écarté ou fusionné, décision), RLS forcée.
- `migrations/0007_s5_training.sql` : `tenant.training_source_id` et unicité du code limitée aux structures qui ne sont pas des bases de formation archivées.
- `migrations/0006_s5_reference.sql` : tables plateforme `currency`, `unit`, `admin_area` (sans `tenant_id`, en lecture pour toutes les structures) et tables de structure `choice_list`, `choice_item` (RLS forcée).
- `scripts/import-areas.ts` (`pnpm db:import-areas`) : import plateforme des zones administratives depuis un fichier officiel, simulation par défaut, `--apply` pour écrire, mise à jour sans suppression.
- `migrations/0005_s5_users.sql` : colonne `user_account.default_department_id` (service principal, prévu par `docs/04`).
- `migrations/0004_s5_configuration.sql` : table `config_entry` et index partiels (un seul brouillon et une seule version publiée par clé).
- `migrations/0003_s5_devices.sql` : colonnes de retrait des appareils.
- `migrations/0002_s4_organization.sql` : table `department`, colonnes `session.mfa_verified_at` et `session.rotated_from`.
- `scripts/migrate.ts` : extensions, migrations Drizzle, `ensureRls`, `ensureGuards`, données de référence. Option `--test` pour la base de test.
- `scripts/seed.ts` : structure fictive `HOP-DEM-0001` et comptes `admin`, `accueil`, `infirmier`, `medecin`, `pharmacie`, `caisse` (mot de passe `MEDHUB_SEED_PASSWORD`) et services fictifs du site `KIN` (accueil, consultations externes, laboratoire, pharmacie, caisse). Option `--tenant CODE` pour créer une structure de test neuve (utilisée par Playwright : `TST-BNC-NNNN`).
- `scripts/reference-data.ts`, `seeds/platform/plans.json` (grille indicative, marqueur `TODO(medhub-decision)`).

---

## 9. `packages/local-db` : base locale chiffrée du navigateur

- `crypto.ts` : un secret maître par poste, **enveloppé deux fois** : par une clé dérivée du PIN (PBKDF2-SHA-256, 600 000 itérations) et par le code de récupération imprimé. HKDF en dérive deux clés non extractibles : la clé de données AES-GCM et la clé HMAC des index de recherche.
- `database.ts` : schéma Dexie, compteurs de numérotation (`nextCounter`).
- `store.ts` (`EncryptedClientStore`) : toutes les lignes sont chiffrées ; WebCrypto ne pouvant pas s'exécuter dans une transaction IndexedDB, les écritures passent par une surcouche puis un vidage. Recherche hors connexion par jetons hachés (trigrammes et clé phonétique) : aucun nom n'est lisible dans IndexedDB.
- `session.ts` (suite S5) : `saveTokens` et `loadTokens` (jetons signés et clés publiques de la plateforme, lisibles avant le PIN car ils ne contiennent que des identifiants et des dates), `wipeLocal` (effacement complet ordonné par le serveur).
- `session.ts` : activation, déverrouillage par PIN, récupération par code imprimé, politique d'échecs (10 essais par défaut). Le poste n'est effacé que si l'outbox est vide : une opération non envoyée n'est jamais perdue.
- Les clés ne vivent qu'en mémoire : un rechargement complet redemande le PIN (comportement voulu, `docs/02-offline-sync.md` section 3).

---

## 10. Paquets `conventions`, `forms`, `config`

- `conventions` : moteur de règles de conventions (pur, déterministe, versionné) et simulateur. `evaluateCoverage` répartit chaque acte entre le tiers et le patient, sur le poste comme sur le serveur. La facture mensuelle au tiers se calcule dans `packages/domain/src/conv/payer-invoice.ts` et s'écrit par `packages/db/src/payer-invoicing.ts`, partagé par l'écran et la tâche de fond.
- `forms` : formulaires cliniques configurables (S9).
- `config` : `tsconfig` de base, configuration ESLint commune (dont les règles de frontières : `src/app/app/**` et `src/features/**` n'importent jamais `src/server/**`, `withPlatformScope` réservé), Prettier.

---

## 11. `apps/web` : application Next.js

### 11.1 Configuration

- Next.js 16.4 (App Router, Turbopack), React 19.3, build `output: 'standalone'`, `distDir` réglable (`NEXT_DIST_DIR`, `.next-e2e` pour Playwright).
- `next.config.ts` : lecture de `.env.local` à la racine du monorepo, en-têtes de sécurité (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, HSTS), paquets internes transpilés, modules natifs externes (`@node-rs/argon2`, `pg`, `pino`).
- `next-intl` 4 : `fr` par défaut, `en` en second, choix mémorisé dans le cookie `NEXT_LOCALE`, fuseau `Africa/Kinshasa`, format `fr-CD`. Toutes les chaînes sont dans `messages/fr.json` et `messages/en.json`.
- Service worker Serwist compilé par esbuild après `next build` (`scripts/build-sw.mjs`, `src/sw.ts`) : précache de la coquille et stratégies hors connexion. Manifeste PWA `public/manifest.webmanifest`.
- `src/proxy.ts` (S4) : règles d'IP de plateforme et d'administration, puis nonce CSP pour chaque document (section 13).

### 11.2 Pages

| Route | Famille | Contenu |
| --- | --- | --- |
| `/` | Publique (RSC) | Accueil commercial : héros avec aperçu du tableau de bord, atouts, modules par onglets, avantages, tarifs indicatifs mensuels et annuels, appel à l'action, pied de page |
| `/connexion` | En ligne | Code de structure (mémorisé), identifiant, mot de passe ; puis, selon le compte, choix d'un mot de passe personnel après un mot de passe temporaire (S5), étape de 2FA ou configuration imposée de la 2FA (S4) ; lien de déverrouillage par PIN si hors connexion |
| `/connexion/activation` | En ligne | Activation du poste : PIN et confirmation, nom et type d'appareil, affichage unique du code de récupération |
| `/app` | Opérationnelle | Tableau de bord : indicateurs, graphique de tendance (Recharts chargé à la demande), activité |
| `/app/patients` | Opérationnelle | Recherche floue hors connexion, enregistrement rapide (`?new=1`), liste avec état de synchronisation |
| `/app/patients/fiche?id=` | Opérationnelle | Fiche patient, constantes avec plausibilité et motif, courbes |
| `/app/diagnostic` | Opérationnelle | État du poste : appareil, opérations en attente, rejets, conflits, dernière synchronisation, accès hors connexion, licence, copie des référentiels, horloge, stockage, version ; synchronisation forcée, rechargement des catalogues, export du journal chiffré pour le support (S5) |
| `/app/bientot?m=` | Opérationnelle | Page d'attente des modules à venir avec la semaine prévue |
| `/app/compte` | En ligne seulement (S4) | Mon compte : double authentification, changement de mot de passe (S5), sessions ouvertes, apparence (thème et langue) |
| `/app/parametres` | En ligne seulement (S4) | Accueil des paramètres filtré par permission : organisation, journal de sécurité, Mon compte, postes et sécurité, utilisateurs, rôles, appareils, référentiels, base de formation |
| `/app/parametres/organisation` | En ligne seulement (S4) | Profil de la structure, sites (ajout, modification, désactivation), services par site |
| `/app/parametres/utilisateurs` | En ligne seulement (S5) | Comptes de la structure : recherche, création avec mot de passe temporaire affiché une fois, profil, site et service principaux, rôles, réinitialisation du mot de passe et de la 2FA, déverrouillage, désactivation et réactivation avec motif |
| `/app/parametres/roles` | En ligne seulement (S5) | Rôles de la structure : membres et nombre de permissions, grille par domaine (patients et soins, laboratoire, pharmacie, finances, administration) avec actions et périmètre, 2FA, duplication, différences et retour au rôle modèle, résumé des changements avant enregistrement |
| `/app/parametres/referentiels` | En ligne seulement (S5) | Listes de choix (création, éléments, ordre, activation, import CSV avec vérification ligne par ligne et modèle téléchargeable) ; catalogues de la plateforme (zones administratives, provinces, devises, unités) |
| `/app/patients/fiche?id=` (S6) | Opérationnelle | Carte d'identité complète, modifiable hors connexion ; historique des modifications en ligne, à la demande |
| `/app/patients/doublons` | En ligne seulement (S6) | Conflits de modification à revoir (valeur en vigueur et valeur envoyée, motif) ; file des doublons possibles : paires classées par score, comparaison côte à côte avec différences surlignées, raisons, « Pas la même personne » avec motif, fusion (dossier conservé, valeur à garder pour chaque différence, motif), fusions récentes et annulation |
| `/app/parametres/formation` | En ligne seulement (S5) | Base de formation : code à communiquer, contenu, création, réinitialisation avec confirmation, bases archivées |
| `/app/parametres/synchronisation` | En ligne seulement (S5) | Postes et sécurité : réglages versionnés (brouillon, publication, historique, restauration) |
| `/app/parametres/appareils` | En ligne seulement (S5) | Postes de la structure : utilisateur, dernière synchronisation, version, état ; retrait (avec dernier envoi autorisé ou non) et déclaration de perte ; recommandation de chiffrement des disques |
| `/app/parametres/securite` | En ligne seulement (S4) | Journal de sécurité de la structure : connexions inhabituelles, tentatives excessives, blocages, changements de 2FA |

La coquille `/app` (`features/shell`) comprend la barre latérale repliable filtrée par permissions, la recherche globale, l'**indicateur de synchronisation** permanent (connecté, synchronisation, hors connexion, attention requise) avec panneau de détail, le bandeau de base de formation, le menu utilisateur (thème, langue, « Mon compte et sécurité », verrouillage `Alt+L`, déconnexion) et le verrouillage automatique après 5 minutes d'inactivité.

### 11.3 Moteur client (`src/client`)

- `runtime.tsx` : phases (`loading`, `no-identity`, `not-activated`, `locked`, `ready`), déverrouillage, requêtes locales réactives, installation du point d'accroche de test.
- `activation.ts`, `identity.ts` : création de la clé d'appareil, enregistrement auprès du serveur, identité locale.
- `sync-loop.ts` : boucle de synchronisation protégée par le verrou Web Locks `medhub-sync` (un seul onglet synchronise), recul progressif en cas d'échec.
- `transport.ts`, `api.ts` : appels courts (délai 20 s), distinction erreur réseau et erreur applicative.
- `browser-state.ts` : état réseau et valeurs mémorisées via `useSyncExternalStore`.
- `service-worker.tsx` : enregistrement et mises à jour contrôlées.
- Sur `AUTH_USER_DISABLED` (S5), la boucle de synchronisation s'arrête, le runtime vide le jeton hors connexion (`revokeOfflineToken` de `packages/local-db`) puis verrouille : le PIN n'ouvre plus le poste, mais les opérations en attente sont conservées si le compte est réactivé.
- `diagnostic-export.ts` (S5) : journal de diagnostic (compteurs, état de synchronisation, métadonnées de l'outbox sans contenu, commandes et codes d'erreur des rejets, conflits, état des jetons et des référentiels, stockage) scellé pour le support avec `sealForSupport` de `packages/sync` (X25519, HKDF-SHA256, AES-256-GCM).
- `features/patients/patient-card.tsx` (S6) : impression de la carte (PDF ID-1 construit sur le poste par `@react-pdf/renderer`, QR par `qrcode`, tous deux chargés à la demande), attribution du jeton à la première impression et nouveau jeton pour une carte perdue (`patient.update`) ; l'écran Patients ouvre directement la fiche quand la recherche est un jeton présent sur le poste.
- `features/patients/server-results.tsx` (S6) : section « Sur le serveur » de l'écran Patients, limitée aux patients absents du poste ; l'ouverture enregistre l'état reçu par `applyRemote` (même chemin qu'un tirage de synchronisation) puis ouvre la fiche.
- `catalogs.ts` (S5) : copie locale des référentiels dans `meta` (`saveCatalogs`, `loadCatalogs` de `packages/local-db`), vérifiée au plus toutes les dix minutes après une synchronisation avec l'empreinte du serveur ; `reloadCatalogs` du runtime la force après une modification. Les données de structure qu'elle contient (sites, services, listes) ne sont pas des données de patient.
- `device-tokens.ts` (S5) : stockage, renouvellement (au plus une fois par heure après une synchronisation réussie) et vérification hors connexion des jetons ; au déverrouillage, un jeton expiré est renouvelé si le réseau est là, sinon le poste reste verrouillé avec « Me connecter en ligne » (l'outbox est conservée). Sur `DEVICE_REVOKED`, le runtime arrête la synchronisation, efface la base locale et l'identité, puis la page de connexion explique le retrait.
- `e2e-hook.ts` : `window.__medhubTest`, compilé **uniquement** quand `NEXT_PUBLIC_MEDHUB_E2E=1` (build Playwright séparé, jamais déployé).

### 11.4 API REST (`/api/v1`)

Toutes les routes passent par `defineRoute` (`server/platform/http.ts`) : identifiant de requête, contrôle d'origine sur les écritures (CSRF), résolution de session, **règles d'IP de la structure** (S4), **permission optionnelle par route** (S4), validation Zod, format d'erreur uniforme (avec `Retry-After` sur 429), `Cache-Control: no-store`, en-tête `Server-Timing` et journalisation des requêtes lentes (S4).

| Méthode et chemin | Rôle |
| --- | --- |
| `GET /api/health` | Sonde de santé |
| `POST /api/v1/auth/login` | Mot de passe ; renvoie `signed_in`, `password_change_required` (S5), `mfa_required` ou `mfa_enrollment_required` ; refuse `AUTH_NO_ACTIVE_ROLE` un compte sans rôle actif (S5) |
| `POST /api/v1/auth/password` | Mot de passe personnel après un mot de passe temporaire, avec le défi signé de l'étape précédente ; poursuit vers la 2FA ou la session (S5) |
| `POST /api/v1/account/locale` | Langue de l'interface enregistrée sur le compte et cookie de langue mis à jour (S5) |
| `POST /api/v1/account/password` | Changement de son mot de passe avec l'actuel ; autres sessions fermées (S5) |
| `GET /api/v1/patients/duplicates`, `POST /api/v1/patients/duplicates/dismiss` | File des doublons et paire écartée avec motif (`patient:merge`) (S6) |
| `GET /api/v1/patients?q=&cursor=` | Recherche serveur (`patient:read`), 20 résultats par page, dossiers fusionnés exclus (S6) |
| `GET /api/v1/patients/state?id=` | État courant d'un patient, enregistré sur le poste comme un changement reçu (S6) |
| `GET /api/v1/patients/history?id=` | Historique champ par champ (`patient:read`), consultation inscrite au journal d'accès (S6) |
| `GET /api/v1/patients/conflicts`, `POST /api/v1/patients/conflicts/resolve` | Conflits de modification et décision avec motif (`patient:merge`) (S6) |
| `POST /api/v1/patients/merge`, `POST /api/v1/patients/unmerge`, `GET /api/v1/patients/merges` | Fusion supervisée, annulation et fusions récentes (`patient:merge`, motif obligatoire) (S6) |
| `GET /api/v1/training`, `POST /api/v1/training` | État de la base de formation (`configuration:read`) ; création ou réinitialisation (`configuration:publish`, step-up) (S5) |
| `GET /api/v1/reference` | Listes de choix et catalogues de la plateforme (`configuration:read`) (S5) |
| `GET /api/v1/reference/catalogs?etag=` | Copie des référentiels pour les postes (tout utilisateur connecté) ; `unchanged` si l'empreinte n'a pas changé (S5) |
| `POST /api/v1/choice-lists`, `.../update`, `.../items`, `.../import` | Création, modification, enregistrement des éléments (step-up) et vérification d'un fichier CSV sans écriture (`configuration:edit`) (S5) |
| `GET /api/v1/roles`, `POST /api/v1/roles`, `POST /api/v1/roles/update` | Rôles avec grilles et membres (`role:read`) ; création ou duplication et modification complète de la grille (`role:manage`, step-up) (S5) |
| `GET /api/v1/users`, `POST /api/v1/users` | Liste des comptes, rôles, sites et services (`user:read`) ; création (`user:create`, step-up) (S5) |
| `POST /api/v1/users/update`, `.../status`, `.../reset-password`, `.../reset-mfa`, `.../unlock` | Profil et rôles (`user:update`), désactivation et réactivation (`user:disable`), réinitialisations et déverrouillage (`user:reset_password`), toujours avec step-up (S5) |
| `POST /api/v1/auth/mfa/verify` | Code TOTP ou code de secours, ouvre la session (S4) |
| `POST /api/v1/auth/mfa/enroll` | Secret, URI `otpauth` et code QR SVG de la 2FA imposée (S4) |
| `POST /api/v1/auth/mfa/activate` | Premier code, codes de secours et session (S4) |
| `POST /api/v1/auth/logout` | Révocation de la session |
| `GET /api/v1/auth/me` | Profil, structure, site, permissions |
| `POST /api/v1/devices/register` | Enregistrement du poste (clé publique Ed25519, code d'appareil à deux lettres) ; depuis S5, renvoie aussi le jeton hors connexion, le jeton de licence, les clés publiques et l'heure serveur |
| `GET /api/v1/config`, `POST /api/v1/config/draft`, `.../discard`, `.../publish`, `.../restore` | Configuration versionnée (`configuration:read`, `configuration:edit`, `configuration:publish`, step-up) (S5) |
| `POST /api/v1/devices/tokens` | Renouvellement des jetons d'un poste actif de l'utilisateur (S5) |
| `GET /api/v1/devices`, `POST /api/v1/devices/revoke` | Liste des postes (`device:read`) ; retrait ou perte (`device:revoke` et step-up) (S5) |
| `POST /api/v1/sync/push`, `GET /api/v1/sync/pull`, `GET /api/v1/sync/status` | Synchronisation |
| `GET /api/v1/account/security` | État de la 2FA et sessions ouvertes (S4) |
| `POST /api/v1/account/mfa/setup`, `.../confirm` | Activation volontaire de la 2FA (S4) |
| `POST /api/v1/account/mfa/recovery-codes` | Nouveaux codes de secours, avec code frais (S4) |
| `POST /api/v1/account/mfa/disable` | Désactivation, refusée si le rôle l'impose (S4) |
| `POST /api/v1/account/sessions/revoke` | Déconnexion d'une session ou de toutes les autres (S4) |
| `POST /api/v1/auth/step-up` | Nouvelle preuve du second facteur dans la session ; l'identifiant de session est renouvelé (S4) |
| `GET /api/v1/organization`, `PATCH /api/v1/organization` | Lecture de l'organisation (`configuration:read`) ; modification du profil de la structure (`configuration:edit` et step-up) (S4) |
| `POST /api/v1/sites`, `PATCH /api/v1/sites` | Création et modification ou désactivation d'un site (S4) |
| `POST /api/v1/departments`, `PATCH /api/v1/departments` | Création et modification ou désactivation d'un service (S4) |
| `GET /api/v1/security/events` | Journal de sécurité de la structure (`audit:review`) (S4) |

### 11.5 Serveur (`src/server`)

- `platform/env.ts` : validation Zod paresseuse des variables (le build n'exige pas les secrets) ; `MEDHUB_FIELD_MASTER_KEY` (32 octets) obligatoire depuis S4, `MEDHUB_SLOW_REQUEST_MS` ajoutée.
- `platform/session.ts` : cookie `medhub_session = <tenantId>.<jeton>.<HMAC>`, seul le SHA-256 du jeton est stocké, recherche sous RLS, inactivité 12 h, durée absolue 7 jours.
- `platform/permissions.ts` : `loadPermissions`, `requirePermission`.
- `platform/tenant.ts` : résolution unique de la structure depuis la session signée (jamais depuis le corps, l'URL ou un en-tête).
- `platform/logger.ts` (pino, JSON), `platform/telemetry.ts` (interface `Telemetry`, adaptateur interne, emplacement pour l'adaptateur Batela).
- `platform/mfa.ts`, `platform/ip.ts`, `platform/security.ts` : voir section 13.
- `modules/core/configuration.ts` (S5) : lecture des valeurs publiées (`loadConfig`), brouillon, publication avec audit `config_publish` (ancienne et nouvelle valeur), archivage, restauration en brouillon ; `requireRecentStepUp` lit la fenêtre de confirmation dans la configuration. La durée du jeton hors connexion et la configuration remise aux postes en dépendent.
- `platform/tokens.ts` (S5) : émission des jetons avec `MEDHUB_SIGNING_*` (`SIGNING_KEY_MISSING` si absentes), clés publiques acceptées (actuelle et `MEDHUB_SIGNING_PREVIOUS_KEYS`), licence calquée sur l'état de la structure et ouvrant tous les modules MVP tant que les abonnements n'existent pas.
- `platform/session.ts` (S5) : `sessionEndReason` ; `platform/tenant.ts` répond `DEVICE_REVOKED` au lieu de `UNAUTHENTICATED` quand la session a été fermée par le retrait de son poste, pour que le poste s'efface au lieu de demander une connexion, et `AUTH_USER_DISABLED` quand son utilisateur a été désactivé, pour que le poste retire l'accès hors connexion.
- `modules/pat/search.ts` (S6) : recherche par `word_similarity` (pg_trgm) ou, en repli, par mots dans `search_text` et début de clé phonétique ; filtres par numéro de dossier (y compris officiel), 9 derniers chiffres du téléphone et année de naissance ; `MEDHUB_SEARCH_TRIGRAM=off` force le repli. `fetchPatient` remet l'état d'un patient (`patientState` du module sync).
- `modules/pat/history.ts` (S6) : historique champ par champ avec auteur et poste (et ligne au journal d'accès), conflits de modification ouverts, décision « garder » ou « appliquer » (valeur appliquée par `updateServerPatient`, origine « revue », audit `conflict_keep` ou `conflict_apply`). `modules/sync/repository.ts` écrit `patient_field_history` à chaque mise à jour synchronisée et à chaque changement fait par le serveur.
- `modules/pat/merge.ts` (S6) : fusion (valeurs choisies appliquées au survivant, `merged_into_id` sur l'autre dossier, instantané dans `patient_merge`, paire passée à « fusionnée », audit `patient_merge`), annulation (valeurs restaurées sauf celles modifiées depuis, dossier séparé, paire rouverte, audit `patient_unmerge`), fusions récentes. `modules/sync/repository.ts` : `updateServerPatient` (nouvelle version, métadonnées par champ, entrée du journal des changements) et `mergedIntoId` dans l'état du patient remis aux postes.
- `modules/pat` (S6) : premier module serveur des patients ; `duplicates.ts` (file des paires ouvertes avec les deux dossiers, paire écartée avec décision tracée). `modules/sync/repository.ts` met en file `pat.detect_duplicates` dans la transaction de chaque enregistrement synchronisé.
- `modules/core/training.ts`, `training-routes.ts` (S5) : construction de la base de formation (lecture de la structure réelle, création de la structure en `prospect`, copie avec nouveaux identifiants, secrets de double authentification rechiffrés pour la nouvelle structure, patients fictifs par `insertServerPatients` du module sync, passage en `active`), archivage de la base remplacée (postes retirés, sessions fermées), audit `training_create`, `training_reset` et `training_seed`.
- `modules/sync/repository.ts` (S5) : `insertServerPatients`, patients créés par le serveur avec la même ligne et la même entrée du journal des changements qu'un enregistrement synchronisé.
- `platform/tokens.ts` (S5) : `supportPublicKey`, remise aux postes avec les jetons.
- `modules/core/reference.ts`, `reference-routes.ts` (S5) : catalogues de la plateforme, listes de choix (création, modification, enregistrement des éléments par code avec désactivation des absents, version incrémentée), vérification d'import sans écriture, copie des référentiels pour les postes avec empreinte SHA-256 ; audit `choice_list_create`, `choice_list_update`, `choice_items_save`.
- `modules/core/roles.ts`, `roles-routes.ts` (S5) : liste avec grilles et nombre d'utilisateurs actifs, création vide ou par duplication (le rôle copié n'est plus rattaché au modèle), modification du nom, de la description, de la 2FA et de toute la grille (version incrémentée), drapeaux privilégié et 2FA recalculés à chaque enregistrement, audit `role_create` et `role_update` (ajouts, retraits, périmètres), événement `role_privileges_changed` quand un droit d'administration change, règle du dernier administrateur.
- `modules/core/users.ts`, `users-routes.ts` (S5) : liste, création avec mot de passe temporaire lisible (`xxxx-xxxx-xxxx`, au moins la longueur minimale configurée), modification du profil et des rôles (affectations closes par `valid_until`, jamais supprimées), désactivation et réactivation, réinitialisation du mot de passe et de la 2FA, déverrouillage ; règle du dernier administrateur vérifiée dans la même transaction (tout changement qui laisserait la structure sans utilisateur actif titulaire de `role:manage` est annulé, `USER_LAST_ADMIN`) ; aucune action sur son propre compte (`USER_IS_SELF`) ; audit et événements de sécurité.
- `modules/sync` (S5) : un poste retiré avec dernier envoi autorisé peut encore pousser ; tout autre contact d'un poste retiré ou perdu ferme ses sessions et répond `DEVICE_REVOKED`.
- `modules/core` : connexion, 2FA, step-up, profil, compte, enregistrement d'appareil (`service.ts`, `routes.ts`) ; organisation et journal de sécurité (`organization.ts`, `organization-routes.ts`).
- `modules/sync` : magasin PostgreSQL du moteur de synchronisation (`pgSyncStore`), routes push, pull et statut.

---

## 12. Identité visuelle et thème sombre

### 12.1 Identité teal

- Palette : fond brumeux `#f3f8f9`, accent teal profond `#0f6b6b`, nuances `#6aafba`, `#b4dadd`, `#a9c1ba`, encre `#0d1d1d`, ardoise `#425658`. Rouge, orange, vert et bleu réservés aux états (alerte, attention, succès, synchronisation).
- Polices Sora (titres) et Plus Jakarta Sans (texte), auto-hébergées par `next/font`.
- Effets de verre (`.glass`), bandes verticales lumineuses (`.hero-backdrop`) et dégradés doux réservés aux pages publiques et à la connexion ; écrans `/app` sobres pour le matériel d'entrée de gamme.
- Composants style shadcn dans `components/ui` (`button`, `badge`, `card`, `input`, `label`), logo SVG (`components/brand/logo.tsx`), icônes `lucide-react`.
- Accessibilité : texte de base 15 px (16 px sur tablette), focus visible, zones tactiles de 44 px, réduction des animations respectée.

### 12.2 Thème sombre (30/10/2026)

- **Trois choix** : Système (par défaut, suit le réglage de l'appareil), Clair, Sombre. Sélecteur `ThemeSwitcher` (`components/theme-switcher.tsx`) en haut de la page publique (et dans son menu mobile), en haut de la connexion, dans le menu utilisateur de `/app` et dans « Mon compte ».
- **Mémorisation par poste** dans le cookie `medhub_theme` : le serveur pose `data-theme` sur `<html>` dès le premier rendu (pas de flash) ; « Système » n'en pose pas et laisse la requête média `prefers-color-scheme` décider, **sans script en ligne** (compatible avec la CSP stricte). Pour les pages servies par le cache hors connexion, le sélecteur réapplique le choix à l'hydratation.
- **Jetons** dans `apps/web/src/app/globals.css` : les variables (`--background`, `--card`, `--primary`, `--muted`, `--border`, états, etc.) sont redéfinies sous `:root[data-theme='dark']` et sous `@media (prefers-color-scheme: dark)` pour `:root:not([data-theme='light'])`. Fond `#0a1515`, cartes `#102020`, accent `#4fb3b5` avec texte foncé `#062222` (contraste AA), états éclaircis (`#4ade80`, `#fb923c`, `#f87171`, `#60a5fa`) sur fonds atténués.
- **Surfaces décoratives** converties en variables : verre (`--glass-*`), bandes du héros (`--hero-*`), fonds de page (`--backdrop-*`), ombres (`--shadow-ink`).
- **Variante Tailwind `dark:`** déclarée (`@custom-variant dark`) avec la même logique, pour les rares cas où un composant doit différer.
- **Couleurs en dur supprimées** : `bg-white` remplacé par `bg-card`, graphiques Recharts et aperçu du héros en `var(--primary)`, `var(--teal-mid)`, `var(--border)`, info-bulle en `var(--popover)`. Les panneaux de marque (côté gauche de la connexion, panneau d'illustration de la page publique) utilisent les jetons fixes `brand` et `brand-deep` ; le code QR de la 2FA reste noir sur blanc pour les caméras.
- `theme-color` du navigateur différent en clair (`#0f6b6b`) et en sombre (`#0a1515`), `color-scheme` déclaré pour les contrôles natifs.
- Vérifié dans le navigateur intégré sur la page publique et la connexion (clair, sombre, système), et par capture Playwright de `/app` et `/app/compte` en sombre.

---

## 13. Sécurité de connexion (S4) : 2FA, limitation de débit, règles d'IP, CSP

### 13.1 Double authentification TOTP

- **Quand** : obligatoire pour tout utilisateur ayant un rôle privilégié ou marqué « 2FA obligatoire » (`role.is_privileged` ou `role.requires_mfa` ; rôles modèles administrateur de structure et direction) ; facultative pour les autres, activable dans « Mon compte ».
- **Connexion en deux temps** : le mot de passe correct ne crée pas de session si un second facteur est requis ; le serveur renvoie un **défi signé** (HMAC avec `MEDHUB_SESSION_SECRET`, lié à la structure, à l'utilisateur et à l'usage `verify` ou `enroll`, valable 5 ou 15 minutes). Le défi n'accorde rien seul.
- **Configuration imposée** : écran « Protégez votre compte », code QR (SVG généré côté serveur par `qrcode`, affiché en image `data:`) et clé manuelle, premier code, puis 10 **codes de secours** (`XXXXX-XXXXX`, alphabet sans caractères ambigus) à imprimer ou noter, affichés une seule fois.
- **Vérification** : code à 6 chiffres (tolérance d'une période de 30 s) ou code de secours (insensible à la casse et aux tirets, usage unique). **Rejeu impossible** : le dernier pas de temps accepté est mémorisé (`mfa_last_step`).
- **Stockage** : secret TOTP chiffré AES-256-GCM avec une clé dérivée par HKDF de `MEDHUB_FIELD_MASTER_KEY` et de l'identifiant de la structure (`v1.<iv>.<chiffré>`) ; codes de secours stockés en SHA-256 seulement.
- **Échecs** : chaque code faux incrémente le compteur de verrouillage progressif du compte (5 échecs : 1 min, 10 : 15 min, 20 : verrouillage) ; le compteur n'est remis à zéro qu'une fois **tous** les facteurs validés.
- **Compte** : régénération des codes de secours et désactivation exigent un code frais ; désactivation refusée si le rôle l'impose.
- **Traçabilité** : audit chaîné `login` (avec la méthode : `password`, `totp`, `recovery_code`, `mfa_enrollment`), `login_failed`, `mfa_failed`, `mfa_enabled`, `mfa_disabled`, `mfa_recovery_regenerated`, `session_revoked` ; événements de sécurité `mfa_enabled` et `mfa_disabled`.
- **Sessions** : liste des sessions ouvertes (navigateur, système, dernière activité, adresse), déconnexion d'une session ou de toutes les autres.

### 13.2 Limitation de débit en base

Compatible cPanel (ni Redis ni processus permanent) : table `rate_limit` à fenêtre fixe, une seule requête atomique.

| Règle | Limite |
| --- | --- |
| Connexions par adresse IP | 30 par 5 minutes |
| Connexions par compte (clé hachée structure + identifiant) | 10 par 5 minutes |
| Vérifications de code 2FA par utilisateur | 8 par 5 minutes |

Au-delà : 429 `RATE_LIMITED` avec `Retry-After`, événement `rate_limited`. À trois fois la limite : **blocage automatique de l'adresse 15 minutes** (`ip_rule` d'origine `auto`) et événement critique `ip_auto_blocked`. Purge horaire des compteurs anciens par le worker.

### 13.3 Règles d'IP

Table `ip_rule` : adresse ou plage CIDR (IPv4 et IPv6), action `block`, `allow` ou `monitor`, portée `platform`, `admin` ou `tenant`, expiration, motif, origine. Appliquées dans `src/proxy.ts` pour la plateforme et `/admin` (avant toute structure), puis dans `defineRoute` pour la structure de la session. Une règle `allow` l'emporte sur un blocage ; des règles `allow` de structure forment une liste blanche. Cache mémoire de 60 secondes. Une base injoignable ne bloque pas la coquille hors connexion. Logique pure testée dans `platform/ip.ts`.

### 13.4 Événements de sécurité

Table `security_event` en ajout seul (triggers) : `rate_limited`, `ip_auto_blocked`, `ip_refused`, `mfa_enabled`, `mfa_disabled`, avec gravité, structure visée, utilisateur, adresse et détail sans donnée de santé. L'écriture d'un événement ne fait jamais échouer la requête.

### 13.5 Politique de sécurité du contenu (CSP)

Chaque document reçoit une CSP avec **nonce neuf** (`src/proxy.ts`) : `script-src 'self' 'nonce-...' 'strict-dynamic'` (plus `'unsafe-eval'` en développement uniquement, exigé par React), `style-src 'self' 'unsafe-inline'` (attributs `style` de React et des graphiques ; aucun script en ligne), `img-src 'self' blob: data:`, `connect-src 'self'`, `worker-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, et `upgrade-insecure-requests` quand l'adresse publique est en HTTPS. Next.js applique le nonce à ses scripts ; toutes les pages sont rendues dynamiquement.

### 13.5 bis CSP et génération de PDF (S6)

`@react-pdf/renderer` place son moteur de mise en page (Yoga) en WebAssembly intégré à une URL `data:` et crée un worker `blob:`. La CSP ajoute donc `'wasm-unsafe-eval'` à `script-src` (compilation WebAssembly seulement, aucun `eval` de JavaScript), `data:` à `connect-src` et `blob:` à `worker-src` ; le nonce et `strict-dynamic` restent la seule porte d'entrée des scripts. Le test Playwright de la CSP vérifie toujours l'absence de `'unsafe-eval'`.

### 13.6 Confirmation par second facteur (step-up) et rotation de session

- Toute modification de configuration (profil de la structure, sites, services, et à venir utilisateurs et rôles) exige `configuration:edit` **et** une preuve du second facteur datant de moins de **15 minutes** (`session.mfa_verified_at`). Une session ouverte avec un code TOTP ou un code de secours en bénéficie d'emblée.
- Au-delà, le serveur répond `AUTH_STEP_UP_REQUIRED` ; l'interface (`useStepUp`) ouvre une boîte « Confirmez votre identité », envoie le code à `/api/v1/auth/step-up` puis rejoue la modification. Sans 2FA configurée, la boîte renvoie vers « Mon compte ».
- **Rotation** : à chaque élévation (step-up, activation de la 2FA depuis « Mon compte »), la session courante est révoquée et une nouvelle est émise (`rotated_from` garde le lien). Un jeton volé avant l'élévation ne porte jamais les droits élevés.
- Les échecs de code comptent dans le verrouillage du compte et la limitation de débit ; chaque step-up est audité (`step_up`).

### 13.7 Connexions inhabituelles

À chaque connexion réussie, l'historique des sessions de l'utilisateur (180 jours) est comparé à la nouvelle : **nouvel appareil** (couple navigateur et système jamais vu) ou **horaire inhabituel** (aucune connexion habituelle à moins d'une heure, dans le fuseau de la structure, à partir de 10 connexions d'historique). Une anomalie écrit un événement `sign_in_anomaly` (gravité « attention ») et figure dans l'audit de connexion. Les administrateurs (`audit:review`) la voient dans **Paramètres, Journal de sécurité**. L'envoi par courriel ou SMS arrivera avec le module de notifications ; aucune géolocalisation n'est disponible pour l'instant.

### 13.8 Appareils, jetons signés et effacement à distance (S5)

- **Jeton hors connexion** (JWS Ed25519, 14 jours, 30 au plus) : vérifié au déverrouillage par PIN avec les clés publiques reçues à l'activation, et lié à la structure, à l'utilisateur et au poste. L'heure de référence est la plus tardive entre l'horloge du poste et la dernière heure serveur connue : reculer l'horloge ne prolonge rien.
- **Jeton de licence** : calculé hors connexion (retard, lecture seule, suspension) et affiché en bandeau ; jamais bloquant pour l'urgence et l'export.
- **Retrait** (`revoked`) : le poste peut, si l'administrateur l'autorise, envoyer une dernière fois ses opérations en attente ; ensuite `DEVICE_REVOKED`. **Perte ou vol** (`lost`) : sessions fermées immédiatement, aucun envoi accepté. Dans les deux cas, au contact suivant, le poste efface toute sa base locale et son identité. Événements `device_revoked` et `device_lost` dans le journal de sécurité, audit `device_revoke` et `device_lost`.
- Les codes d'appareil ne sont jamais réutilisés (numérotation hors connexion).

### 13.10 Utilisateurs et mots de passe (S5)

- **Création** en ligne par un administrateur, mot de passe temporaire affiché une seule fois, `must_change_password` : la connexion s'arrête à l'étape « Choisissez votre mot de passe » (défi signé `password`, 15 minutes) avant toute 2FA ou session.
- **Politique** : voir `core/password-policy.ts` ; un refus renvoie `AUTH_PASSWORD_WEAK` avec la liste des raisons, traduites à l'écran ; réutiliser le mot de passe actuel est refusé (`AUTH_PASSWORD_REUSED`).
- **Désactivation** : jamais de suppression ; sessions fermées, postes informés à leur synchronisation suivante.
- **Réinitialisations** par l'administrateur : mot de passe (temporaire, verrouillage levé), 2FA (secret, codes de secours et sessions supprimés ou fermés), déverrouillage. Chacune est tracée dans l'audit et le journal de sécurité (`password_reset`, `mfa_reset`, `user_disabled`, `user_enabled`).
- **Rôles** : au moins un rôle actif pour se connecter (`AUTH_NO_ACTIVE_ROLE`), au moins un administrateur actif par structure (`USER_LAST_ADMIN`). L'éditeur de rôles reste à faire.

### 13.11 Rôles et permissions (S5)

- Catalogue des périmètres par ressource dans `packages/shared` (`RESOURCE_SCOPES`, d'après `docs/05` section 3, plus « toute la structure » partout) ; la table de référence `permission.scopes_allowed` est remplie à chaque migration.
- Liste des droits d'administration (`PRIVILEGED_PERMISSIONS`) : gestion des rôles et des utilisateurs, publication de configuration, retrait d'appareil, export d'audit, abonnement, accès à distance.
- Les permissions sont relues à chaque requête : un changement de rôle s'applique tout de suite côté serveur ; les postes le reçoivent avec leurs jetons à la synchronisation suivante.
- Pas encore livrés : conditions ABAC (horaires, sites, plafonds), évaluation des périmètres (ils sont enregistrés et seront appliqués par les modules concernés), aperçu « voir comme ».

### 13.12 Référentiels (S5)

- Données de la plateforme livrées avec leur source (`packages/shared/src/reference.ts`) : devises ISO 4217, unités UCUM, 26 provinces (Constitution de 2006, codes ISO 3166-2:CD). Aucun niveau inférieur n'est inventé : territoires, villes et communes viennent d'un fichier officiel importé par la plateforme.
- Lecteur CSV partagé (`packages/shared/src/csv.ts`) : séparateur « ; », « , » ou tabulation détecté, guillemets, retours à la ligne dans un champ, marque d'ordre d'octets d'Excel, numéros de ligne du fichier.
- Les imports de listes suivent les étapes de `docs/06` section 7 (modèle, vérification, rapport, confirmation) sans passer par un job : une liste de choix reste petite (2 000 lignes au plus).

### 13.13 Langues (S5)

- 860 messages en français et en anglais (`apps/web/messages`), aucune chaîne d'interface dans le code (les derniers restes, suffixe « (copie) » des rôles dupliqués et noms des langues, sont passés dans les messages).
- Langue résolue par le cookie `NEXT_LOCALE`, français à défaut ; à chaque connexion réussie, le serveur pose ce cookie avec la langue du compte (`user_account.locale`, désormais dans le profil). Le sélecteur de la coquille et de « Mon compte » enregistre aussi le choix sur le compte.
- Test `test/unit/messages.test.ts` (analyseur ICU `@formatjs/icu-messageformat-parser`, dépendance de développement) : mêmes clés, messages valides, mêmes variables dans les deux langues, pas d'accent français dans l'anglais (sauf noms de langues), et chaque clé littérale appelée par `useTranslations` ou `getTranslations` existe (plus de 500 appels vérifiés, avec le composant le plus proche quand un fichier en déclare plusieurs).

### 13.14 Diagnostic et journal pour le support (S5)

- Clé publique du support (X25519) dans l'environnement du serveur, remise aux postes avec leurs jetons et conservée localement ; clé privée uniquement sur le poste du support (`pnpm keys:support`, `pnpm support:decrypt`).
- Le journal ne lit jamais le contenu chiffré des opérations, sauf le nom de commande et le code d'erreur des opérations rejetées ; il reste lisible du seul support même s'il circule par un canal non sûr.

### 13.15 Base de formation (S5)

- Structure `is_training` liée à sa structure réelle (`training_source_id`), créée et remplacée à la demande, jamais supprimée : les tables cliniques restent en ajout seul, même pour des données inventées.
- Une base remplacée garde son code mais ne permet plus de se connecter ; l'unicité du code ignore les bases de formation archivées.
- Les secrets de double authentification sont scellés par structure : ils sont ouverts avec la clé de la structure réelle et rescellés pour la base de formation.

### 13.16 Doublons de patients (S6, première tranche)

- Poste : `features/patients/similar.ts` cherche dans l'index local chiffré (nom complet, nom de famille, téléphone) et applique le score ; le formulaire montre les patients semblables au-delà du seuil d'alerte et demande une confirmation explicite, valable pour les valeurs saisies (tout changement relance la vérification).
- Serveur : `apps/worker/src/duplicates.ts` compare le dossier aux voisins qui partagent le début de la clé phonétique ou les 9 derniers chiffres du téléphone (200 au plus), enregistre chaque paire au-delà du seuil de candidat une seule fois et l'inscrit à l'audit (`duplicate_detected`).

### 13.17 Fusion de patients (S6)

- Aucune ligne clinique, financière ou de rendez-vous n'est réécrite : le dossier fusionné garde ses lignes et pointe vers le survivant ; la fiche du survivant affiche les constantes de tous les dossiers rattachés, même par fusions successives.
- Sur le poste, un dossier fusionné disparaît des listes, de la recherche, du tableau de bord et de l'alerte de doublon ; sa fiche redirige vers le dossier conservé avec un bandeau.
- Le mode « quatre yeux » (validation par un second utilisateur) attend le module d'approbations ; la fusion exige pour l'instant `patient:merge` et un motif.

### 13.18 Identité complète et scénario P2 (S6)

- Partie démographique de P2 vérifiée contre PostgreSQL avec deux postes : téléphone de A et adresse de B gardés, aucun conflit, historique des deux champs ; même date de naissance changée par les deux : valeur du premier arrivé gardée, conflit ouvert puis arbitré.
- Les allergies et antécédents du scénario P2 relèvent du dossier médical (S8).
- Une seule personne à contacter pour l'instant (valeur structurée fusionnée d'un bloc) ; la liste de contacts en union (`patient.add_contact`) viendra avec le reste de la fiche.

### 13.19 Patients provisoires et décès (S6)

- `packages/domain/src/pat/lifecycle.ts` : types de dossier provisoire (`unknown`, `newborn`), commande `patient.mark_deceased` (retrait avec motif obligatoire, motif gardé dans le journal des opérations seulement), règle `blockedByDeath` partagée.
- Une commande clinique déclare l'acte qu'elle porte (`patientAct`) : le poste la refuse avant de l'écrire dans la file d'envoi, le serveur la rejette (`PAT_DECEASED`) si un autre poste a déclaré le décès entre-temps.
- La détection de doublons ignore les dossiers provisoires (leur nom ne décrit personne) et s'exécute à l'identification ; `POST /api/v1/patients/duplicates/report` place une paire signalée par un utilisateur dans la file (`reasons = ['manual']`).

### 13.20 Sensibilité des dossiers (S6)

- `packages/domain/src/core/access.ts` : rang des niveaux, niveau d'un rôle (`sensitivity_max` de la permission `patient:read`, sinon tout pour un rôle qui marque la sensibilité, sinon normal), niveau de l'utilisateur (le plus large de ses rôles).
- `patient.set_sensitivity` (permission `patient:mark_sensitive`) ; l'enregistrement et la modification d'identité ne peuvent plus changer le niveau. Les champs « transitoires » d'une commande (motifs) restent dans `op_log` et ne sont jamais fusionnés dans l'entité.
- Protocole : un changement de pull peut porter `evict: true` (données absentes) ; le poste retire alors le patient et toutes les lignes qui lui sont rattachées (`patientIdOf` de chaque entité), index de recherche compris.

### 13.21 Favoris et périmètre de synchronisation (S6)

- `patient_favorite` en ajout seul (une ligne par bascule, la dernière gagne), envoyée à son seul propriétaire.
- `sync_scope_rule` (règle de la structure, règles par rôle, la plus large gagne) et `device_patient` (ce que chaque poste détient, épinglage depuis la recherche serveur). Mode « tout » par défaut ; mode « périmètre » : créés sur le poste, favoris, épinglés, activité récente (dernière modification ou dernière constante). Les visites, rendez-vous et hospitalisations rejoindront la règle avec leurs modules.
- Le pull applique dans l'ordre : permission de lecture, propriétaire des favoris, sensibilité, périmètre. Un patient qui entre dans le périmètre arrive avec son dossier complet en tête de page ; un patient qui en sort est retiré du poste.

### 13.22 Rendez-vous, files et triage (S7)

- Configuration (`queue`, `appointment_type`, `schedule_template`, `schedule_exception`) éditée en ligne, envoyée aux postes dans la copie des catalogues avec les soignants actifs et le fuseau de la structure.
- Entités synchronisées : `encounter` (visite), `queue_ticket`, `triage` (ajout seul), `appointment`. Aucune n'accepte de suppression.
- Transitions « premier arrivé gagne » (`transition` d'une commande) : une commande dont l'état de départ ne tient plus (ticket déjà appelé, rendez-vous déjà annulé) est gardée dans `op_log` avec le statut `merged` et l'avertissement `TRANSITION_IGNORED`, sans modifier la ligne. Les champs d'une transition appliquée suivent l'ordre d'arrivée au serveur et non les horloges des postes.
- Créneaux (`holdsSlot`) : à l'arrivée d'une réservation ou d'un déplacement, le serveur recalcule la capacité du créneau depuis l'agenda (fuseau de la structure, exceptions, surréservation) et compte les rendez-vous qui l'occupent ; au-delà, `RDV_SLOT_TAKEN`, hors agenda, `RDV_SLOT_UNAVAILABLE`. Le poste refusé garde la ligne marquée et propose un autre créneau.
- Numéros hors connexion : ticket `{PRÉFIXE}-{POSTE}-{NNN}` par file, poste et jour ; visite `{SITE}-{POSTE}-{AAAA}-{SEQ6}`.
- Le décès refuse aussi l'ouverture d'une visite et un triage postérieurs.
- Périmètre de synchronisation : une visite récente compte comme activité, un rendez-vous d'hier aux sept prochains jours fait entrer le patient.

### 13.23 Dossier longitudinal (S8)

- Entités synchronisées en union (`allergy`, `medical_history`, `problem`, `program_enrollment`) : tous les ajouts sont gardés, retrait ou résolution par une transition « premier arrivé gagne » avec motif ; « aucune allergie connue » est une ligne datée.
- `clinical_event` : une ligne par fait clinique (constante, triage, visite, allergie, antécédent, problème), écrite par le serveur ; `origin_tenant_id` prépare les copies d'autres structures (SHARE).
- `record_access.log` : l'ouverture d'un dossier est mise en file sur le poste, même hors connexion (une entrée par patient et par utilisateur toutes les dix minutes), puis stockée dans `data_access_log` et dans le journal d'audit chaîné avec l'action `read`.
- Constantes : `vital_sign_definition` par structure (plausibilité, marge de tendance, plages normales par sexe et âge, aucune plage clinique fournie), calculs partagés (IMC, Mosteller, âge exact, tendance, NEWS2 du Royal College of Physicians, 2017).
- Accès d'urgence : `break_glass.start` (motif, durée bornée à 24 h, 4 h par défaut), `break_glass_event`, événement de sécurité et audit `break_glass`, revue unique (`audit:review`). Les dossiers sensibles sont désormais envoyés à tous les lecteurs et verrouillés sur le poste (décision du porteur du 02/11/2026, à la place du retrait de S6) ; la lecture serveur et l'historique les ouvrent pendant un accès en cours.
- Programmes chroniques : `program` (intervalle, grâce), inscriptions, statut de suivi partagé (`followUpStatus`), liste d'appels en ligne.
- Croissance : tables LMS officielles de l'OMS (22 fichiers, 2006 et 2007) converties en JSON avec leur source, entrée `@medhub/domain/who-growth` chargée à la demande ; Z-scores avec la correction de l'OMS au-delà de 3 ET pour les indicateurs de poids, percentiles, alertes de malnutrition.

### 13.24 Consultation, formulaires et prescription (S9)

- Notes : `clinical_note` en ajout seul, opération signée par l'appareil conservée (`signed_operation`, `signed_op_id`) et vérifiable (`verifyNoteSignature` : clé publique de l'appareil, contenu identique) ; brouillons chiffrés (`saveDraft`, `loadDraft`, `deleteDraft` de la base locale).
- Diagnostics : `diagnosis` en ajout seul, liste `diagnosis_catalog_item` importée et envoyée dans la copie des catalogues.
- Formulaires : paquet `@medhub/forms` (schéma, expressions sur liste blanche avec `jsep`, moteur partagé), `form_definition`, `form_version` (garde de configuration : publiée figée), `form_response` ; le moteur serveur appelle le crochet `checkEntity` pour vérifier une réponse contre sa version publiée.
- Prescription : `drug` et `drug_interaction_rule` importés, `prescription` et `prescription_item` en ajout seul (annulation : statut seulement), `medication_statement` en union, `medication_reconciliation` immuable ; contrôles partagés `checkPrescription` relancés par le serveur, alerte non vue dans `security_event`.
- Ordonnance : PDF A5 et QR générés sur le poste (bibliothèques chargées à la demande), page publique `/verifier` lue sous la portée plateforme (statut, date, structure), limitation `verify-ip`.
- Scénario P1 automatisé : `apps/web/e2e/p1-consultation.spec.ts` (critère de sortie de J1).

### 13.25 Tarification, facturation et caisse (S10)

- Tarifs : `service_item`, `price_list`, `price` daté (historique), `exchange_rate` immuable, `tenant_currency` (arrondi), `tax` inactive ; règles pures `resolvePrice`, `rateFor` (direct ou inverse, avertissement de taux ancien), `convertWith` en entiers, `roundCash`.
- Facture : `invoice` (garde `medhub_invoice_guard` : identité fixe, facture finalisée figée), `invoice_line` en ajout seul (une ligne sans prix remplacée par une ligne avec prix), `billing_rule` ; facture complémentaire et entrée du journal des changements écrites par le serveur.
- Caisse : `cash_session` (garde : session close figée), `payment` immuable (remboursement de signe opposé) ; `quote`, `settlement`, `invoiceBalance`, `expectedCash` partagés ; rapprochement `reconcileSession` à la clôture.
- Quatre yeux : `approval_request` (décision figée), `discount_grant`, `credit_note`, `approval_threshold` ; `applyApproval` partagé entre la décision en ligne et l'approbation automatique sous le plafond du rôle.
- Moteur de synchronisation : le crochet `checkEntity` reçoit le contexte du poste (session de caisse d'un autre poste refusée).
- Scénario Playwright `p1-cash.spec.ts`.

### 13.9 Mesure de la durée des requêtes

Réponse au point ouvert de J0 (une connexion restée 20 s sans réponse) : chaque route renvoie `Server-Timing: app;dur=N`, la métrique `http.duration_ms` est émise, et toute requête plus lente que `MEDHUB_SLOW_REQUEST_MS` (2 s par défaut) est journalisée avec l'état du pool (`total`, `idle`, `waiting`) pour distinguer pool saturé, requête lente ou verrou.

---

## 14. `apps/worker` : tâches de fond

- Lancé par cron chaque minute (`pnpm worker:tick` en développement, bundle unique tsup en production).
- Verrou consultatif (un seul tick à la fois), `FOR UPDATE SKIP LOCKED`, budget de temps, reprises (1 min à 12 h), lettres mortes, enregistrement de chaque passe dans `job_tick`.
- Planification `job_schedule` avec un analyseur cron minimal en UTC.
- Tâches : `system.ping`, `audit.verify_chains` (chaque nuit à 01:30 UTC, alerte si une chaîne est rompue), `security.purge_rate_limits` (chaque heure, S4).

---

## 15. Infrastructure, déploiement et intégration continue

- `infra/scripts/release.mjs` (`pnpm release`) : archive versionnée contenant le serveur standalone, l'entrée Passenger `web/app.cjs` (le serveur Next.js 16 est un module ES), le worker, le script de migration autonome.
- `infra/cpanel/` : `deploy.sh`, `migrate.sh` (sauvegarde `pg_dump` préalable), `rollback.sh`, `backup.sh` (sauvegarde chiffrée), `cron.txt`, `htaccess.template`, `checklist-resultats.md` (à remplir chez l'hébergeur).
- `infra/scripts/generate-keys.mjs` (`pnpm keys:generate`) : secrets de session, clés maîtresses (champs, fichiers, sauvegardes), paire Ed25519.
- `infra/scripts/dev.mjs` : lancement du développement (PostgreSQL Docker si disponible, sinon local).
- `infra/docker/` : PostgreSQL de développement.
- `.github/workflows/ci.yml` :
  - job `verify` : rôle `medhub_app` non superutilisateur, migrations, typecheck, lint, tests, isolation, tests de propriétés, build, contrôle du budget de 1,5 Mo compressés, `pnpm audit`, archive sur étiquette ;
  - job `e2e` : migrations et seed, Chromium, suite Playwright, traces téléversées en cas d'échec ;
  - variables de CI non secrètes (`MEDHUB_SESSION_SECRET`, `MEDHUB_FIELD_MASTER_KEY` propres à la CI).

---

## 16. Tests et résultats

| Suite | Contenu | Résultat |
| --- | --- | --- |
| `packages/shared` | UUID, HLC, argent, codes | 9 tests verts |
| `packages/domain` | Commandes, recherche, plausibilité, stock, numérotation | 10 tests verts |
| `packages/db` (unitaires) | Hachage d'audit | 2 tests verts |
| `packages/db` (isolation, `pnpm db:test-isolation`) | RLS activée et forcée partout, une fabrique par table, lectures, mises à jour et insertions croisées refusées, triggers, chaîne d'audit | **91 tests verts** (71 avant S4, puis `mfa_recovery_code`, `department`, `config_entry`, `choice_list` et `choice_item`) |
| `packages/local-db` | Chiffrement, PIN, récupération, absence de nom en clair | 5 tests verts |
| `packages/sync` | Banc de propriétés : 500 opérations, deux postes, coupures, réponses perdues, doublons absorbés | 11 tests verts |
| `apps/worker` | Analyseur cron, tick, reprises, lettres mortes | 3 tests verts (le test des deux ticks réels dispose de 60 s : il dépassait les 5 s par défaut de Vitest quand toutes les suites tournent ensemble) |
| `apps/web` (unitaires, S4) | Correspondance d'adresses et décisions d'IP, chiffrement du secret, TOTP sans rejeu, codes de secours, défis signés | 11 tests verts |
| `apps/web` (intégration PostgreSQL) | Synchronisation réelle (160 opérations, RLS, triggers, audit) ; 2FA de bout en bout (rôle non privilégié, configuration imposée, code faux, rejeu refusé, code de secours à usage unique, désactivation refusée par le rôle, chaîne d'audit intacte, limitation de débit et événement) | 7 tests verts (23 au total pour `apps/web` avec l'organisation et les tests unitaires) |
| Playwright `sync-bench.spec.ts` | Deux navigateurs réels, 500 opérations, coupures, réponses perdues | 500 opérations (226 enregistrements, 96 modifications, 178 constantes), 109 cycles coupés, 41 réponses perdues ; zéro rejet, zéro doublon, convergence, aucun nom en clair |
| Playwright `sync-bench.spec.ts` (second scénario) | Enregistrement hors connexion par le formulaire, rechargement, synchronisation | Vert |
| Playwright `public.spec.ts` | Page publique vers connexion ; bouton désactivé hors connexion ; projet tablette | Vert |
| Playwright `mfa.spec.ts` (S4) | Configuration imposée de la 2FA à l'écran, codes de secours, seconde connexion avec code faux puis bon code, activation du poste, « Mon compte » en thème sombre, création d'un site, modification après expiration de la preuve avec boîte de step-up, **effacement à distance** d'une tablette déclarée perdue (second navigateur : identité et IndexedDB vides, message sur la page de connexion) ; création d'un utilisateur à l'écran, mot de passe temporaire, première connexion dans un autre navigateur avec mot de passe refusé puis accepté, désactivation, duplication d'un rôle puis modification de sa grille, liste de choix importée d'un CSV avec ligne fautive puis enregistrée, provinces proposées dans les adresses, passage en anglais enregistré sur le compte puis retour au français, catalogues rechargés et journal exporté puis ouvert avec la clé du support, base de formation créée puis connexion au code de formation dans un autre navigateur (S5) ; fusion de deux dossiers depuis la file (valeur choisie, vérifiée en base), réception sur le poste avec redirection de l'ancienne fiche, puis annulation, patient présent seulement sur le serveur trouvé, ouvert sur le poste puis retrouvé dans la liste locale (S6) ; dans `sync-bench.spec.ts`, fiche complétée hors connexion (profession, nom de la mère, commune) puis synchronisée, valeurs et historique vérifiés en base, carte imprimée (PDF vérifié), jeton synchronisé puis « scanné » dans la recherche qui ouvre la fiche (S6) ; dans `sync-bench.spec.ts`, le même patient saisi une seconde fois déclenche l'alerte « Un patient semblable est déjà enregistré » sans rien créer (S6) ; CSP à nonce neuf | 2 tests verts |
| `apps/web` intégration configuration (S5) | Valeurs par défaut, validation, brouillon par un rédacteur et publication refusée sans `configuration:publish`, archivage, trigger d'immuabilité (modification et suppression refusées), restauration, jeton de 21 jours après publication, fenêtre de step-up configurée, audit chaîné | 5 tests verts (32 au total pour `apps/web`) |
| `packages/domain` doublons (S6) | Scénario P3 (95), date exacte contre année, variantes d'orthographe et sexe différent, parent commun compté une fois, numéros congolais | 5 tests verts (42 au total pour le paquet) |
| `apps/worker` doublons (S6) | Paire P3 enregistrée une fois avec score et raisons, homonyme de sexe différent écarté | 1 test vert (4 au total pour le worker) |
| `packages/domain` fusion (S6) | Valeurs reprises (naissance avec son indicateur), annulation sans écraser une valeur récente, chaînes de fusions, refus d'une fusion sur soi-même | 4 tests verts (46 au total pour le paquet) |
| `packages/domain` et `packages/forms` (S9) | Notes, diagnostics, import CIM-10 ; expressions (allowlist, `constructor`, `__proto__`, longueur, profondeur), moteur de formulaire, publication ; prescription (chaque alerte, imports, quantité, code de vérification) | 30 tests verts |
| `apps/web` intégration (S9) | Signature de note vérifiée et refusée sans clé, correction, diagnostics, import ; publication, version figée, code en double, réponses refusées ; passage outre refusé, alerte non vue signalée, annulation, lignes immuables, traitements habituels, vérification publique | 11 tests verts |
| Playwright `p1-consultation.spec.ts` (S9) | Scénario P1 : accueil (recherche « Mukendi » trouve « Moukendi »), triage hors connexion, consultation hors connexion (allergie vue, alerte bloquante sur l'amoxicilline, autre antibiotique, ordonnance et note signées), synchronisation : zéro rejet, triage, note signée, ordonnance et visite « en consultation » vérifiés en base | Vert |
| `packages/domain` finances (S10) | Choix du prix, prix datés, taux direct et inverse, arrondi, imports ; totaux de facture, règles de facturation ; paiement USD en CDF, monnaie, paiement partiel, montant attendu, clôture | 26 tests verts |
| `apps/web` intégration (S10) | Tarifs et historique, facture complémentaire, prix saisi, devise ; sessions, paiements, référence en double, écart signalé ; remises et avoirs approuvés, demande propre refusée, avoir total, plafond, remboursement | 9 tests verts |
| Playwright `p1-cash.spec.ts` (S10) | Visite facturée hors connexion, paiement en CDF hors connexion au taux du jour avec arrondi à 50 CDF et monnaie, reçu, clôture ; vérifié en base, zéro rejet | Vert |
| `packages/domain` carte (S6) | Jeton opaque de longueur fixe, relu depuis une saisie de douchette, numéros de dossier refusés | 2 tests verts (51 au total pour le paquet) |
| `apps/web` intégration recherche serveur (S6) | Mêmes attentes avec `pg_trgm` et en repli : nom, variante d'orthographe, accents, dossier fusionné exclu, année, téléphone en groupes, numéro de dossier, nom de la mère, permission, état remis au poste | 6 tests verts (3 par mode) |
| `packages/domain` requête de recherche (S6) | Nom et année, téléphone et numéro de dossier, nom composé et année future | 3 tests verts |
| `apps/web` intégration scénario P2 (S6) | Deux postes hors connexion : champs différents gardés sans conflit et visibles sur les deux postes, historique et journal d'accès ; même date de naissance : valeur du premier arrivé, conflit visible puis appliqué, double décision refusée, audit chaîné | 2 tests verts |
| `apps/web` intégration fusion (S6) | Permission, valeurs choisies sur le survivant, pointeur sur l'autre dossier, constante non modifiée, entrées du journal des changements, paire « fusionnée », double fusion refusée, fusions récentes, annulation avec valeur récente conservée, paire rouverte, double annulation refusée, audit chaîné | 3 tests verts |
| `apps/web` intégration file des doublons (S6) | Paires visibles avec `patient:merge` seulement, paire écartée une fois avec motif et audit chaîné ; une tâche de détection par enregistrement synchronisé, même avec des accusés perdus | 2 tests verts et une vérification ajoutée au banc PostgreSQL |
| `apps/web` intégration base de formation (S5) | Permission et step-up, copie (services, liste, configuration publiée, comptes actifs seulement), 40 patients fictifs sans téléphone avec leurs entrées du journal des changements, connexion au code de formation avec le mot de passe et la double authentification habituels, réinitialisation (ancienne base archivée, postes retirés, même code), pas de base de formation d'une base de formation, audit chaîné des deux structures | 5 tests verts |
| `apps/web` journal de support (S5) | Fichier scellé par un poste ouvert par le script du support (interopérabilité navigateur et Node) | 1 test vert (61 au total pour `apps/web`) |
| `packages/sync` enveloppe de support (S5) | Lisible avec la clé privée du support seulement, altération détectée | 1 test vert |
| `packages/domain` formation (S5) | Code de formation, patients fictifs valides, reproductibles, sans téléphone | 2 tests verts (37 au total pour le paquet) |
| `apps/web` messages (S5) | Parité des clés, messages ICU valides et mêmes variables, aucun reste de français en anglais, clés appelées par le code présentes | 4 tests verts (55 au total pour `apps/web`) |
| `apps/web` intégration référentiels (S5) | Catalogues de la plateforme, permission refusée, step-up, code de liste pris, vérification d'import sans écriture, enregistrement, désactivation au lieu de suppression, copie des postes avec empreinte, sans éléments inactifs ni autre structure, audit chaîné | 5 tests verts (51 au total pour `apps/web`) |
| `packages/domain` et `packages/shared` référentiels (S5) | Lecture CSV (Excel français, guillemets, BOM, lignes), 26 provinces uniques, import de listes et de zones administratives avec rapport d'erreurs | 6 tests verts |
| `apps/web` intégration rôles (S5) | Lecture sans droit de gestion, step-up exigé, grille avec périmètres appliquée dès la requête suivante, rôle devenu privilégié avec 2FA et événement de sécurité, duplication et code pris, dernier administrateur protégé, catalogue et périmètres refusés hors liste, audit détaillé et chaîné | 6 tests verts (46 au total pour `apps/web`) |
| `packages/domain` rôles (S5) | Permissions et périmètres du catalogue, doublons, codes, rôle privilégié, différences de grilles, rôle modèle | 4 tests verts (32 au total pour le paquet) |
| `apps/web` intégration utilisateurs (S5) | Création avec mot de passe temporaire, step-up et permission exigés, identifiant pris, rôle inconnu ; première connexion avec mot de passe refusé (courant, réutilisé) puis accepté ; profil et rôles avec affectation close conservée ; dernier administrateur protégé par rôle et par désactivation, action sur soi refusée ; sessions d'un utilisateur désactivé fermées avec motif `user_disabled` ; déverrouillage, réinitialisation de la 2FA et du mot de passe ; refus sans rôle actif ; changement de son mot de passe ; audit chaîné | 8 tests verts (40 au total pour `apps/web`) |
| `packages/domain` utilisateurs (S5) | Politique de mot de passe (phrase acceptée ; court, courant, nom ; minimum jamais abaissé), schémas et rôles à ajouter ou clore | 5 tests verts (28 au total pour le paquet) |
| `packages/sync` jetons (S5) | Signature et vérification, rotation des clés, `kid` inconnu, mauvaise clé, charge utile falsifiée, type de jeton, empreinte des permissions | 3 tests verts (14 au total pour le paquet) |
| `apps/web` intégration appareils (S5) | Jetons à l'activation et au renouvellement, step-up exigé, dernier envoi d'un poste retiré puis refus et sessions fermées, poste perdu coupé immédiatement, double retrait refusé, liste réservée aux administrateurs, événements de sécurité | 4 tests verts (27 au total pour `apps/web`) |
| `packages/domain` (S4) | Schémas d'organisation, règle du dernier site actif, champs modifiés, détection des connexions inhabituelles, heures dans le fuseau de la structure | 9 tests verts (19 au total pour le paquet) |
| `apps/web` intégration organisation (S4) | Permission refusée à l'accueil, step-up exigé puis périmé, profil, sites et services avec codes uniques et dernier site actif, audit chaîné intact, nouvel appareil signalé et visible des seuls administrateurs, rotation de session à l'activation de la 2FA | 5 tests verts |

Commandes de contrôle avant chaque commit : `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm db:test-isolation` (table métier touchée), `pnpm test:props` (synchronisation touchée).

---

## 17. Documentation produite et mise à jour

- `guide.md` : prérequis, installation pas à pas (PostgreSQL avec ou sans Docker), variables d'environnement (tableau complet), création du schéma et de la démonstration, lancement, test du hors connexion, commandes, tests (dont Playwright), organisation du code, déploiement cPanel, sauvegardes, CI, Git, section « Sécurité de connexion et apparence » (S4), reste à faire, dépannage.
- `docs/avancement.md` : état de J0 et de S4, tableau du critère de sortie J0, décisions, écarts à valider, marqueurs `TODO(medhub-decision)`, dépendances et budget, revues de risque, matrice de compatibilité, journal des sessions.
- `docs/07-ui-ux.md` : identité teal (29/10/2026) et thème sombre (30/10/2026).
- `README.md` : présentation courte et renvois.
- `walkthrough.md` : ce document.

---

## 18. Décisions prises et écarts par rapport à `docs/`

| Date | Sujet | Décision |
| --- | --- | --- |
| 29/10/2026 | Identité visuelle | Teal, verre au public et à la connexion, `/app` sobre (validé par le porteur) |
| 29/10/2026 | Versions | TypeScript 6.0.3 et ESLint 9.39 (compatibilité `typescript-eslint` et `eslint-config-next`), `lucide-react` 1.62.0 (politique d'âge minimal de pnpm) |
| 29/10/2026 | Service worker | Compilé par esbuild après `next build` (`@serwist/next` ne gère pas le build Turbopack) |
| 29/10/2026 | Argon2id | Sous-chemin `@medhub/db/password` pour garder le worker sans module natif |
| 29/10/2026 | Passenger | Entrée `web/app.cjs` qui importe le serveur standalone ES |
| 29/10/2026 | Rechargement de `/app` | Nouveau déverrouillage par PIN (clés en mémoire seulement) |
| 29/10/2026 | RLS | Appliquée par introspection après chaque migration (à valider) |
| 29/10/2026 | Cookie de session | `<tenantId>.<jeton>.<HMAC>` (à valider) |
| 29/10/2026 | Table `job` | Sans RLS de structure (à valider) |
| 29/10/2026 | Rôles | `role.tenant_id` obligatoire, rôles modèles copiés par structure (à valider) |
| 29/10/2026 | `patient.field_meta` | HLC et version par champ (à valider) |
| 29/10/2026 | Permission `device:register` | Ajoutée au catalogue (à valider) |
| 29/10/2026 | Périmètre de synchronisation | Toute la structure, filtrée par permission (temporaire, `sync_scope_rule` en S6) |
| 30/10/2026 | Banc Playwright | Build de production dédié `.next-e2e`, service worker bloqué, structure neuve par passe (à valider) |
| 30/10/2026 | Thème sombre | Livré sur toute l'application alors que `docs/07` le prévoyait en phase 2 (demande du porteur) ; document mis à jour |
| 30/10/2026 | Défi 2FA | Jeton signé sans état plutôt qu'une table de défis : il n'accorde rien seul, expire en 5 ou 15 minutes, et les échecs alimentent le verrouillage du compte (à valider) |
| 30/10/2026 | Codes de secours | Remplacés (supprimés puis recréés) lors d'une régénération : ce sont des identifiants, pas des données cliniques ni financières (à valider) |
| 30/10/2026 | Tables de sécurité | `rate_limit`, `ip_rule`, `security_event` sans `tenant_id` (colonne `target_tenant_id`) car elles servent avant la résolution de la structure (à valider) |
| 30/10/2026 | Clé des secrets 2FA | Dérivée par HKDF de `MEDHUB_FIELD_MASTER_KEY` et de la structure, en attendant l'enveloppe complète (DEK par structure en base) prévue par `docs/03` section 5 (à valider) |
| 30/10/2026 | CSP | `style-src 'unsafe-inline'` conservé pour les attributs `style` de React ; aucun script en ligne autorisé (conforme à `docs/03` section 7) |
| 30/10/2026 | Clés publiques des jetons | Remises au poste à son activation (en ligne, TLS) puis conservées localement, au lieu d'être compilées dans l'application : un même build sert tous les environnements (à valider) |
| 30/10/2026 | Licence avant SADM | Jeton calqué sur l'état de la structure, tous les modules MVP, aucun plan ni limite inventés (à valider) |
| 30/10/2026 | Postes activés avant S5 | Sans jeton, ils restent utilisables jusqu'à leur prochaine synchronisation, qui leur en remet un (à valider) |
| 01/11/2026 | Carte patient | Jeton aléatoire attribué à la première impression (champ synchronisé, dernier écrit gagnant si deux postes impriment hors connexion au même moment) ; modèle de carte fixe en attendant `document_template` ; lecture par douchette ou saisie, pas encore par la caméra (à valider) |
| 01/11/2026 | CSP | `'wasm-unsafe-eval'`, `connect-src data:` et `worker-src blob:` pour la génération de PDF sur le poste (à valider) |
| 01/11/2026 | Recherche serveur | Pagination par décalage (20 résultats) ; seuil de `word_similarity` à 0,45 complété par le début de la clé phonétique ; un patient ouvert depuis le serveur reste sur le poste (à valider) |
| 31/10/2026 | Conflits d'identité | Comportement de `docs/02` (valeur du premier arrivé gardée, conflit à revoir) appliqué ; `docs/08` P2 demandait la valeur au HLC le plus récent : contradiction tranchée par le porteur le 01/11/2026 en faveur de `docs/02`, `docs/08` aligné ; revue des conflits réservée à `patient:merge` (à valider) |
| 31/10/2026 | Fusion | Survivant par défaut : le dossier le plus ancien ; une valeur vide prend celle de l'autre dossier ; à l'annulation, une valeur modifiée depuis la fusion est conservée ; quatre yeux reporté au module d'approbations (à valider) |
| 31/10/2026 | Doublons | Voisins choisis par début de clé phonétique ou fin de numéro de téléphone avant le calcul du score ; noms des parents lus dans `patient.extra` en attendant les champs démographiques complets (à valider) |
| 31/10/2026 | Base de formation | Code `FOR-` et fin du code de la structure ; réinitialisation par archivage et recréation sous le même code plutôt que par suppression ; comptes copiés avec leurs mots de passe et double authentification ; 40 patients fictifs (à valider) |
| 31/10/2026 | Journal de diagnostic | Chiffré pour une clé publique du support (X25519) remise aux postes avec leurs jetons ; sans clé configurée, pas d'export (à valider) |
| 30/10/2026 | Langue | La langue du compte s'impose à la connexion ; avant la connexion, le choix du poste (cookie) ou le français (à valider) |
| 30/10/2026 | Données de référence | Tables plateforme sans `tenant_id` (`currency`, `unit`, `admin_area`) ; provinces livrées avec leur source, niveaux inférieurs importés d'un fichier officiel par la plateforme ; listes de choix par structure (à valider) |
| 30/10/2026 | Copie locale des référentiels | Récupérée par empreinte après la synchronisation plutôt que par le journal des changements ; non chiffrée car sans donnée de patient (à valider) |
| 30/10/2026 | Périmètres des permissions | « Toute la structure » proposé pour chaque ressource en plus des périmètres de `docs/05` (défaut des rôles modèles tant que magasins, caisses et affectations n'existent pas) ; un seul périmètre par ligne de ressource à l'écran (à valider) |
| 30/10/2026 | Rôle privilégié | Calculé : rôle modèle privilégié ou rôle qui accorde un droit d'administration ; la 2FA y est alors imposée (à valider) |
| 30/10/2026 | Grille d'un rôle | Remplacée en entier à chaque enregistrement (lignes de configuration), l'historique étant dans l'audit (à valider) |
| 30/10/2026 | Administrateur (règle du dernier) | Est administrateur tout utilisateur actif titulaire d'un rôle en vigueur qui accorde `role:manage` (à valider) |
| 30/10/2026 | Mot de passe temporaire | Généré par le serveur et affiché une fois à l'administrateur ; la réinitialisation par lien courriel ou SMS arrivera avec NOTIF (à valider) |
| 30/10/2026 | Utilisateur désactivé | Ses postes vident le jeton hors connexion mais gardent l'outbox chiffrée, plutôt que d'effacer la base locale (à valider) |
| 30/10/2026 | Configuration versionnée | `config_entry` pour les réglages simples, publication immédiate (`effective_from` = publication) ; les publications datées dans le futur arriveront avec les tarifs (S10) (à valider) |
| 30/10/2026 | Step-up | Fenêtre de 15 minutes après la dernière preuve du second facteur pour toute modification de configuration, valeur codée en attendant la configuration versionnée de S5 (à valider) |
| 30/10/2026 | Organisation | Modifications appliquées directement avec audit ; le cycle brouillon et publication de `docs/06` arrive avec la configuration versionnée (S5). Sites et services pas encore distribués aux postes par la synchronisation (S5, référentiels) (à valider) |
| 30/10/2026 | Connexions inhabituelles | Signalées dans le journal de sécurité de la structure ; notification par courriel ou SMS reportée au module NOTIF ; pas de pays (aucune source de géolocalisation) (à valider) |

---

## 19. Points ouverts, risques et décisions attendues

- **Clôture de J0** : liste de contrôle cPanel sur l'hébergement réel et premier déploiement ; validation par le porteur des écarts marqués « à valider ».
- **Connexion lente isolée** : une requête de connexion restée 20 s sans réponse, une fois sur une dizaine de passes, non reproduite. L'instrumentation de S4 (section 13.6) permettra de l'expliquer si elle revient.
- **Périmètre de synchronisation** : un nouveau poste télécharge toute la structure ; priorité en S6 (`sync_scope_rule`).
- **Compte administrateur de démonstration** : depuis S4, `admin` de `HOP-DEM-0001` doit configurer la 2FA à sa prochaine connexion (rôle privilégié). Les structures fictives `TST-BNC-*`, `TST-ISO-*`, `TST-MFA-*`, `TST-UIX-*` s'accumulent dans les bases de développement et de test (aucune suppression automatique, règle 9).
- **Risques matériels** : quota IndexedDB et coût de PBKDF2 (600 000 itérations) sur tablettes d'entrée de gamme, à mesurer pendant le pilote.
- **Marqueurs `TODO(medhub-decision)`** : grille tarifaire publique (valeurs indicatives en attendant), fournisseurs SMS et paiement (adaptateurs `console` et `manual`).
- **Dépendances ajoutées en S4** : `otplib` 13.5.0 et `qrcode` 1.5.4, **côté serveur uniquement** (aucun impact sur le budget client).

---

## 20. Suite du plan de développement

S4 est terminée (`docs/11-feuille-de-route.md`) : authentification complète avec 2FA, structures, sites et services, RLS sur toutes les tables, rôles et permissions vérifiés côté serveur, audit chaîné, coquille PWA, mise en page, indicateur de synchronisation, protections de la plateforme. Les salles, horaires d'ouverture et jours fériés de `docs/modules/core.md` arrivent avec les rendez-vous et files (S7).

S5 et S6 sont terminées. En S6 : la détection des doublons, la fusion supervisée et réversible, l'identité complète avec historique, la revue des conflits (partie démographique de P2), la recherche serveur, la carte patient avec QR, les patients provisoires, le décès, la sensibilité des dossiers, les favoris et le périmètre de synchronisation ont été livrés. S7 (rendez-vous, files, triage) est terminée, S8 (dossier longitudinal) est terminée côté code.

S9 est terminée côté code : consultation, notes signées, diagnostics codés, formulaires (FORM), prescription avec alertes, réconciliation simple, ordonnance avec QR. Le critère de sortie de J1 est atteint en test automatisé (scénario P1 : accueil, triage et consultation hors connexion, synchronisation sans aucun rejet).

S10 est terminée côté code : tarifs et devises, facture panier, caisse multi-devises avec arrondi, sessions et clôture, remises et avoirs approuvés par un second habilité.

S11 est en cours : moteur de conventions et modèles A à D, tiers et bénéficiaires, couverture des lignes, bons d'envoi, urgences, accords préalables, garanties, simulateur, factures mensuelles aux tiers, rejets, refacturation et règlements sont livrés ; reste le scénario P4 complet. Suite de J2 : pharmacie et stock (S12), laboratoire (S13), super-admin (S14).
