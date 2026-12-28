# Rapport de préparation — inscription AoutfIA

## Périmètre

Intégration préparée dans `/workspace/AoutfIA-release`, worktree indépendant créé sur `origin/security/gemini-server` (`5b61e2a`). Le dépôt source `/workspace/AoutfIA` n’a pas été modifié par cette intégration. Aucun commit, push ou déploiement de cette intégration n’a été effectué. Les contrôles distants décrits ci-dessous ont été effectués sur le projet Supabase AoutfIA et sur le service Render existant.

## Changements

- Ajout du flux Supabase Auth par email, confirmation, profil `pending`, approbation/révocation et bannissement par administrateur : `auth.js`, `auth-client.js`, `admin.html`, `admin.js`, `supabase-auth.js`.
- Protection côté serveur des routes de profil, administration et IA; validation de session, statut, rôle administrateur, limites/CORS et configuration publique sans clé secrète : `server.js`.
- Migration de profil, trigger de synchronisation de confirmation email et refus d’accès client direct : `supabase/migrations/20261228000100_aoutfia_access_profiles.sql`; assertions RLS : `supabase/tests/aoutfia_access_profiles_rls.sql`.
- Intégration de l’écran d’inscription, du chargement différé de l’application et d’un stockage local isolé par compte : `index.html`, `app.js`, `style.css`. Le service worker met en cache les pages auth/admin et n’intercepte pas les API : `sw.js`.
- Références de variables vides uniquement dans `.env.example` et `render.yaml`; documentation de préparation dans `SUPABASE_SETUP.md` et `README.md`.
- Suite locale sans dépendance externe : `tests/auth-integration.test.js`, lancée par `npm test`.

Les corrections distantes d’IA, de validation, de dédoublonnage des vêtements, de cache, de limites, d’en-têtes et d’adresse IP de Render ont été conservées; les différences UI/backend ont été intégrées au-dessus de la tête distante demandée.

## État distant vérifié

- Le projet Supabase dédié « AoutfIA » est actif en offre Free, région Paris. Le projet « Travel maps » reste inchangé.
- La migration `aoutfia_access_profiles` a été appliquée au nouveau projet; RLS est activé et les rôles `anon` et `authenticated` n’ont aucun droit direct sur la table. L’analyse Supabase signale à titre informatif l’absence de politique RLS, cohérente avec le refus volontaire de tout accès direct aux clients : [explication Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy). Le rôle `service_role` conserve ses droits.
- Les URL d’authentification GitHub Pages et `http://localhost:3000/` sont configurées.
- Les variables Supabase ont été enregistrées dans l’environnement privé du service Render Free existant en mode « Save only ». Aucun déploiement n’a été lancé. La clé secrète n’est ni affichée ni présente dans le worktree.
- Aucun profil/utilisateur ni SMTP externe n’a été créé/configuré. La clé secrète n’a pas été vérifiée par un parcours d’exécution réel.

## Vérifications exécutées

- `node --check` sur `server.js`, `supabase-auth.js`, `app.js`, `auth-client.js`, `auth.js`, `admin.js`, `sw.js` et le test : réussi.
- Parsing JSON de `package.json` et `manifest.json` : réussi.
- `git diff --check` : réussi.
- `npm test` : 1 test end-to-end réussi contre un faux serveur Supabase local — inscription sans session avant confirmation, session après confirmation, profil pending, validation, approbation, bannissement, accès admin refusé aux non-admins, RLS simulée, API IA refusée sans session et après bannissement, CORS et routes frontend.
- Vérification HTML locale : IDs uniques et références des scripts présentes; aucun nom de variable de secret serveur dans les fichiers frontend.
- Vérifications SQL réelles en lecture seule : table RLS activée sans politique, droits clients absents et droits `service_role` présents; trigger de synchronisation présent; exécution directe de sa fonction refusée aux rôles clients. Les variables Supabase attendues sont présentes dans Render, mais leur valeur et validité en exécution ne sont pas vérifiées.

Le test de parcours utilise un faux serveur Supabase et le fichier pgTAP n’a pas été exécuté : `psql` et `pg_prove` ne sont pas présents localement et l’extension pgTAP n’est pas installée dans le projet. La migration a bien été appliquée à la base réelle et son état a été vérifié en lecture seule; aucun parcours utilisateur réel n’a encore été testé.

## Restant avant publication

1. Confirmer la disponibilité d’un domaine personnalisé avec accès DNS. L’envoi public par email nécessite un SMTP externe personnalisé; aucun compte ni réglage SMTP n’a été autorisé/créé. Brevo propose jusqu’à 300 emails/jour sans carte, avec domaine et activation SMTP; Resend propose 3 000 emails/mois (100/jour) et exige un domaine vérifié.
2. Après autorisation de la configuration SMTP gratuite, tester un vrai email de confirmation. Le SMTP par défaut Supabase est limité aux adresses autorisées de l’équipe et à 2 emails/heure.
3. Créer/valider le compte administrateur et tester approbation et bannissement avec des comptes de test autorisés. Aucun compte utilisateur n’existe pour le moment.
4. Effectuer un essai navigateur réel, contrôler les URL de redirection, CORS et le cycle de session; vérifier que la clé secrète n’est utilisée que côté serveur. Les tests locaux actuels utilisent un faux Supabase et ne prouvent pas l’exécution réelle du secret.
5. Examiner la limitation de débit en mémoire, le fait que CORS ne protège pas des clients non navigateur et le chargement de Supabase CDN (v2 non épinglée). Publier seulement après réussite des tests réels et confirmation qu’aucun coût supérieur à 0 $ ne s’applique. Toute publication ultérieure sur `security/gemini-server` peut déclencher le déploiement Render automatique; GitHub Pages suit `main`.

Aucun de ces changements n’a été publié. Le worktree conserve des modifications locales non commitées.
