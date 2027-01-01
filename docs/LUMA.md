# Provisionnement de Luma

`CONFIGURATION` déploie `luma-client-worker` avant `main-client-worker`, qui déclare le binding interne `LUMA_CLIENT`. Le worker Luma déclare la D1 `luma_data` et l’index Vectorize `lumaris-luma`.

`src/database/schema.ts` et `schema.json` définissent les trois tables conversationnelles et les clés naturelles des tables modifiables par Luma. Le synchroniseur crée et maintient ces tables par compte client. `resolveD1Bindings` associe ensuite le nom `luma_data` à l’identifiant D1 de ce compte.

Les clés des tables ÉcoleDirecte et des chapitres décrivent l’identifiant de ligne employé par le worker, sans reconstruire ni remplacer les tables existantes. Avant une écriture, le worker vérifie qu’une seule ligne correspond; la confirmation utilise aussi `rowid` et une comparaison des valeurs d’origine dans l’UPDATE atomique.

Avant la publication du Worker, `ensureVectorizeIndexes` liste les index du compte, crée celui manquant en 1024 dimensions/cosine et refuse une dimension incompatible. La configuration du Worker contient uniquement le binding et le nom de l’index, sans identifiant Cloudflare d’un autre client.

Le quota de questions des parents n’ajoute aucune table : la règle et les compteurs sont des lignes de `settings.workspace_prefs`. Les échanges de Luma vont uniquement dans l’AI Gateway : `luma_turns` et `luma_messages` restent vides.

L’index local de développement peut être créé avec Wrangler dans `luma-client-worker` :

```sh
npx wrangler vectorize create lumaris-luma --dimensions=1024 --metric=cosine
```

Pour un déploiement client, l’updater provisionne un index distinct dans le compte Cloudflare associé à cette instance. Le jeton utilisé par l’updater doit autoriser la gestion Vectorize en plus des Workers et D1 déjà déployés.
