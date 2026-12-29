# Secrets du Worker

Le Worker a besoin de `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_ACCOUNT_TOKEN`
pour gérer les Workers et les D1, ainsi que de `UPDATER_TOKEN` pour protéger
les routes d'administration accessibles depuis l'extérieur. Les valeurs sont
des secrets Cloudflare : elles ne sont jamais placées dans `wrangler.jsonc`,
dans une collection exportée ou dans Git.

## Configurer ou remplacer le token d'administration

Depuis ce dépôt, exécutez :

```bash
npx wrangler secret put UPDATER_TOKEN
```

Wrangler demande la valeur sans l'afficher dans la commande. Utilisez un token
aléatoire dédié d'au moins 32 caractères. Si vous remplacez un token existant,
mettez la même nouvelle valeur dans RequestLab, variable d'environnement
`updaterToken`, sans exporter la collection avec cette valeur.

Exemple de requête :

```bash
curl -X GET \
  -H "Authorization: Bearer $UPDATER_TOKEN" \
  "https://update-client-account.<sous-domaine>.workers.dev/workers"
```

Dans RequestLab, la collection fournie contient l'en-tête
`Authorization: Bearer {{updaterToken}}`. Renseignez la variable `updaterToken`
dans l'environnement local avant d'exécuter les requêtes. Les routes
`/credentials` et `/api/internal/*` ne sont pas publiques, même avec ce token :
elles sont appelées par les liaisons de services Worker.

## Secrets Cloudflare utilisés par l'updater

Configurez les autres secrets par Wrangler, ou via le script
`sync-secrets.js` si vous devez les synchroniser depuis un environnement
local. Ne collez jamais les valeurs dans ce fichier :

```bash
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put CLOUDFLARE_ACCOUNT_TOKEN
```

Les valeurs actuellement déployées ne peuvent pas être relues depuis Wrangler.
Utilisez une nouvelle valeur uniquement si vous avez besoin de faire une
rotation, puis vérifiez que le secret Cloudflare possède les permissions
nécessaires aux opérations décrites dans `README.md`.
