# Worker updater

[Procédure de migration et contrôles de mise en service](SECURITY_ROLLOUT.md)

Ce Worker redéploie directement les Workers Cloudflare configurés, sans
GitHub Actions et sans liaison entre GitHub et Cloudflare.

Pour chaque cible, il :

1. télécharge l'archive publique GitHub de la branche configurée en une seule requête ;
3. lit `wrangler.jsonc` et convertit ses bindings ;
4. bundle les dépendances npm publiques réellement importées, puis envoie les
   assets et les modules à l’API Cloudflare ;
5. crée le Worker s'il n'existe pas, ou met à jour celui qui existe ;
6. active le sous-domaine `workers.dev` du Worker ;
7. déploie immédiatement la nouvelle version.

## Configuration

Définir les secrets/variables du Worker :

- `CLOUDFLARE_ACCOUNT_TOKEN` : token API Cloudflare ayant les droits Workers nécessaires et `Account Analytics Read` pour les statistiques de requêtes ;
- `CLOUDFLARE_ACCOUNT_ID` : compte Cloudflare par défaut ;
- `GITHUB_TOKEN` n'est pas nécessaire pour les dépôts publics. Les dépôts privés
  ne sont pas pris en charge sans authentification GitHub.

`CONFIGURATION` accepte une URL simple :

```json
{"main-website":"https://github.com/organisation/main-website"}
```

Ou une configuration complète :

```json
{
  "main-website": {
    "repository": "https://github.com/organisation/main-website",
    "worker": "main-website",
    "accountId": "account-id-optionnel",
    "branch": "main",
    "mainModule": "src/index.js",
    "assetsDirectory": "src/frontend"
  }
}
```

Le nom du Worker est la valeur `worker`, ou la clé JSON si `worker` n'est pas
spécifié. Le compte indiqué par `accountId` est prioritaire sur
`CLOUDFLARE_ACCOUNT_ID`. Les requêtes manuelles et le cron quotidien à 02:00
UTC utilisent le même déploiement direct.

## Workers internes (service bindings)

Certains Workers ne sont pas exposés publiquement : ils ne servent qu'à être
appelés par d'autres Workers du compte via un **service binding** déclaré dans
le `wrangler.jsonc` du consommateur, ex. :

```jsonc
"services": [{ "binding": "ED_CLIENT", "service": "ed-client-worker" }]
```

| Worker | Rôle | Binding côté consommateurs |
|---|---|---|
| `security-client-worker` | Contrôles de blocage IP temporaires; aucun compte n'est bloqué | `SECURITY_CLIENT` depuis les Workers auth et MEGA |
| `ed-client-worker` | Miroirs D1 de notes, devoirs et emploi du temps importés depuis l'appareil | `ED_CLIENT` |
| `mega-client-worker` | Stockage MEGA interne (fichiers, état applicatif, stats) — aucun fichier utilisateur n'est chargé en mémoire, les téléchargements renvoient des URLs publiques MEGA | `MEGA_CLIENT` |
| `crons-client-worker` | Worker cron interne : purge D1 des tâches, maintenance et déclenchement quotidien de l'updater à 02:00 | `UPDATER`, `AI_CLIENT`, `TIMETABLE`, `SUBJECTS_DATA`, `settings` |
| `ai-client-worker` | Modèles, analyse et historique IA | `AI_CLIENT` |

Le Worker public de jeu `lumaquiz-client-worker` utilise le service interne `MAIN_CLIENT` pour accéder au quiz de son organisateur.

Pour déployer ces workers internes, ajouter leurs dépôts à `CONFIGURATION` :

```json
{
  "ed-client-worker": "https://github.com/organisation/ed_client_worker",
  "mega-client-worker": "https://github.com/organisation/mega-client_worker",
  "authentication-client-worker": "https://github.com/organisation/authentication-client-worker",
  "crons-client-worker": "https://github.com/organisation/crons-client-worker",
  "main-client-worker": "https://github.com/organisation/main-client-worker",
  "lumaquiz-client-worker": "https://github.com/organisation/lumaquiz-client-worker"
}
```

L'ordre compte : `crons-client-worker` doit être déployé **après** `ed-client-worker` et
`update-client-account` (ses service bindings `ED_CLIENT` / `UPDATER` doivent
exister). Le cron quotidien de l'updater a été retiré de ce worker : il est
désormais déclenché par `crons-client-worker` via `POST /api/internal/all`.
Le service binding attend le rapport complet; le cron attend directement le
handler planifié. Le déploiement ne tourne donc pas après une réponse dans un
`waitUntil` de 30 secondes.

La mise à jour globale applique d'abord le schéma D1, puis déploie les workers,
et enfin réconcilie les matières. Si la migration D1 échoue, les déploiements
dépendants sont arrêtés pour éviter qu'un worker crée ou écrive une table
incomplète. Le passage `homeworks` → `ed_homeworks` conserve ainsi les données
de la table source avant le redémarrage du worker ED.

La valeur `service` du binding doit correspondre au **nom du Worker déployé**
(la clé JSON ou le champ `worker`). Les réglages du compte permettent de modifier les secrets MEGA et les clés de fournisseurs IA autorisés via une liaison interne. ÉcoleDirecte est authentifié depuis l'appareil et ne requiert aucun secret dans les workers.

## Limites du Worker Free

Le déploiement est volontairement borné à 100 fichiers et 5 MiB par fichier.
Cela évite de dépasser rapidement les limites de sous-requêtes et de mémoire
d'un Worker Free. Pour un dépôt plus important, il faut réduire les fichiers
déployés ou utiliser un pipeline externe.

Les bases D1 et Workflows référencés dans `wrangler.jsonc` sont gérés
automatiquement : un Worker absent du compte est **créé** par le déploiement
(`PUT /workers/scripts`), une base D1 déclarée avec un `database_name` et un
identifiant placeholder `__D1_ID_*__` est **créée si elle n'existe pas** (ses
tables restent à créer via les migrations du dépôt), et le sous-domaine
`workers.dev` de chaque script est synchronisé avec `workers_dev` du
`wrangler.jsonc` — `false` coupe bien l'URL publique des workers internes.
Les Workflows doivent déjà exister dans le compte Cloudflare cible. Les
dépendances npm sont téléchargées depuis esm.sh pendant le déploiement
pour remplacer les imports bare que l'API Workers ne peut pas résoudre seule.
Les secrets ne sont jamais lus
depuis GitHub : ils doivent être fournis séparément comme bindings Cloudflare.

Les routes personnalisées de domaine ne sont pas créées par cet updater. Il
gère le sous-domaine `workers.dev` des Workers clients selon leur manifeste et
renvoie l'état dans `workersDevUrl`, au format
`<worker>.<account-subdomain>.workers.dev`.

Toutes les routes de gestion de cet updater sont internes. `workers_dev` est
désactivé et aucun endpoint de déploiement n'accepte d'appel direct depuis
Internet. `main-client-worker` vérifie d'abord le JWT et la session Lumaris,
puis appelle l'updater avec son service binding `UPDATER`. Les routes `/all`,
`/workers`, `/storage`, `/gateway`, `/resources`, `/database`, `/credentials`,
`/analytics/*` et `/api/internal/*` ne sont utilisables que par les bindings
internes déclarés. Le navigateur ne reçoit jamais le jeton Cloudflare ni les
valeurs des secrets; les diagnostics de Secret Store n'exposent que les noms.

## Schéma D1 des comptes clients

`src/database/schema.json` est le schéma déclaratif de référence, importé par
`src/database/schema.ts`. Le synchroniseur crée les bases, tables, colonnes et
index déclarés. Les index sont contrôlés par nom, colonnes et unicité ; une
définition distante divergente est signalée sans suppression ni remplacement.
La route de vérification renvoie `missing_indexes` et `mismatched_indexes`.

Les lignes `ensure_rows` remplissent les réglages absents. Une table peut
déclarer `ensure_rows_update_columns` pour maintenir certaines colonnes de
référence à l’identique sur les lignes existantes. Seules ces colonnes sont
modifiées; les valeurs actives et les préférences personnelles restent intactes.
La vérification signale les valeurs différentes dans `mismatched_rows`, et la
synchronisation indique les lignes corrigées dans `rows_updated`. La table
`settings.customization` utilise cette règle pour ses colonnes `default_light`
et `default_dark`.

Le déploiement ordonne `security-client-worker` avant `authentication-client-worker`, `mega-client-worker` et `main-client-worker`. Il déclare leurs liaisons, mais ne provisionne pas le secret partagé HMAC: l’API Cloudflare ne permet pas de relire la valeur d’un secret déjà installé, et aucune interface ni base du gestionnaire ne sert de coffre partagé. Installer manuellement la même valeur de `SECURITY_SERVICE_SECRET` dans les trois Workers par le flux secret Cloudflare, puis appliquer la migration D1 du dépôt `security-client-worker`. Avant ces deux étapes, l’authentification échoue fermée et MEGA refuse les requêtes qui portent une IP cliente. La clé ne transite jamais par l’interface d’administration, `CONFIGURATION`, les logs ou Git.

Une entrée peut aussi déclarer `renamed_from` pour renommer une table. Si elle
ajoute explicitement `drop_existing_for_rename: true`, le synchroniseur supprime
la table cible existante, conserve les lignes de la table source renommée et
retire uniquement les anciens index listés dans `drop_indexes_after_rename`.
La déclaration `school_data.ed_homeworks` utilise cette procédure pour remplacer
l’ancienne table vide et conserver les devoirs de `homeworks`.
