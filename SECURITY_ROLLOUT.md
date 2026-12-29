# Mise en service des protections Lumaris

Ce document concerne les administrateurs autorisés. Effectuer les essais sur une instance isolée et des données fictives. Pour chaque instance, obtenir l’accord de son administrateur avant toute intervention.

## Priorité immédiate

Si l’ancienne version de l’outil de mise à jour est accessible, en restreindre immédiatement l’accès public côté hébergeur, y compris les routes personnalisées et les aperçus. Préserver les traces utiles avec accès restreint. Examiner les journaux d’administration, les déploiements, les changements de configuration et les accès inhabituels. Une exposition éventuelle ne prouve pas une intrusion. Faire évaluer tout incident par l’exploitant et examiner ses obligations de notification. Renouveler les identifiants concernés en cas de doute sur leur confidentialité.

## Ordre de migration

1. Sauvegarder la configuration et les bases dans un espace protégé. Tester la restauration. Suspendre les mises à jour automatiques pendant la bascule et vérifier les révisions de code utilisées. Un déploiement depuis une branche publique demande de protéger ses droits d’écriture.
2. Mettre à jour l’outil depuis une source de confiance. Garder `workers_dev` désactivé et vérifier les liaisons internes `SELF` et `UPDATER`. Les opérations passent par `main-client-worker`, qui vérifie le JWT et la session avant chaque action. Ne pas réintroduire de route publique d’administration ni de jeton d’update dans le navigateur.
3. Sur `ai-client-worker`, configurer le nouveau secret `AI_CF_API_TOKEN` séparément. Restreindre ses permissions aux opérations IA utilisées sur ce seul compte, dont la consultation et la suppression de l’historique Gateway. Vérifier les statistiques et le catalogue. Le déploiement retire l’ancien `CLOUDFLARE_API_TOKEN` de ce Worker. Renouveler le jeton de gestion précédemment partagé et vérifier qu’aucune version active ne conserve sa valeur. Ne pas copier le nouveau jeton de gestion dans le service IA.
4. Mettre à niveau les services de données, l’IA, puis l’authentification et l’API du compte dans la même fenêtre. Vérifier la migration du registre de sessions, le coffre de secrets et les bindings du compte. Préparer les bases D1 nommées dans les manifestes avant la mise à jour. Pour le changement de mot de passe, un unique coffre doit être identifiable sur le compte. Une configuration ambiguë interrompt cette opération. L’outil renseigne l’identifiant du compte IA. En déploiement manuel, configurer aussi `CLOUDFLARE_ACCOUNT_ID` sur le service IA. Prévoir une reconnexion des utilisateurs. Vérifier ensuite les tâches planifiées et le service de jeu. Déployer le site avec la bonne origine HTTPS. Les origines de test doivent être isolées des données réelles.
5. Pour l’annuaire `accounts-vm`, installer un secret indépendant `ACCOUNTS_SERVICE_TOKEN` sur les deux serveurs avant la bascule. Les clients directs de l’ancienne API devront passer par un service autorisé. Aucun appel à l’annuaire depuis le navigateur. Consulter le README de la VM.
6. Renseigner la notice publique après validation du responsable de chaque traitement. Voir `PRIVACY.md` dans le dépôt du site.

## Recette et reprise

Vérifier sur une instance d’essai la connexion web et native, les permissions parentales, la révocation, la restauration d’une session, l’import scolaire sans IA puis avec accord, le nettoyage des copies, les exports, la suppression d’une conversation et une partie invitée. Contrôler que les tâches planifiées se terminent. Examiner le résultat des migrations, des secrets et des liaisons après un deuxième déploiement. Vérifier que les logs et sauvegardes historiques suivent la politique de conservation retenue.

En cas d’échec, maintenir les routes administratives fermées, interrompre les mises à jour automatiques et revenir à une version compatible vérifiée. Éviter de restaurer un ancien secret partagé ou une route de gestion ouverte. Documenter les anomalies sans joindre de données scolaires ni de clés.
