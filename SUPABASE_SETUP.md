# Configuration AoutfIA — état avant publication

AoutfIA utilise Supabase Auth pour l’inscription et la connexion par email. Après confirmation de l’adresse, le profil est `pending` jusqu’à approbation. Le backend doit vérifier la session et le statut avant d’autoriser l’analyse photo, la génération ou l’administration; un profil `banned` doit être bloqué côté serveur.

La garde-robe et les photos restent dans le stockage local du navigateur, sans téléversement dans Supabase. Chaque compte a sa propre clé de stockage sur un appareil partagé. Au premier accès, les vêtements déjà présents dans l’ancienne clé locale sont transférés vers le premier compte qui ouvre l’application.

## État des services

- Le projet Supabase dédié « AoutfIA » est actif en offre Free, dans la région Paris. Le projet antérieur « Travel maps » n’a pas été modifié.
- La migration `aoutfia_access_profiles` a été appliquée au projet AoutfIA. La table a RLS activé; les rôles `anon` et `authenticated` n’ont aucun droit direct et `service_role` conserve ses droits. L’analyse Supabase relève à titre informatif l’absence de politique RLS, cohérente avec le refus voulu de l’accès client direct; voir [l’explication Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).
- Les URL d’authentification GitHub Pages et `http://localhost:3000/` sont autorisées.
- Les variables Supabase nécessaires ont été enregistrées dans l’environnement privé du service Render Free existant en mode « Save only ». Aucun déploiement n’a été lancé; la clé secrète n’est pas incluse dans ce dépôt ni ce document.
- Aucun compte utilisateur AoutfIA n’a été créé. Aucun fournisseur SMTP externe n’a été créé ni configuré.

## SMTP et inscriptions publiques

Le serveur SMTP par défaut de Supabase est réservé aux tests : il envoie uniquement aux adresses autorisées de l’équipe du projet et est limité à 2 emails par heure. Une confirmation email publique nécessite un fournisseur SMTP personnalisé.

Deux offres gratuites ont été vérifiées :

- [Brevo](https://www.brevo.com/free-smtp-server/) annonce jusqu’à 300 emails par jour, sans carte. Sa [procédure d’intégration Supabase](https://developers.brevo.com/docs/supabase-smtp-integration) exige un compte, un domaine avec accès DNS pour publier SPF/DKIM, et un expéditeur vérifié; l’activation SMTP peut aussi devoir être demandée.
- [Resend](https://resend.com/pricing) inclut 3 000 emails par mois, avec une limite de 100 par jour sur le plan gratuit. Sa documentation [exige un domaine que l’on possède et vérifie](https://resend.com/docs/dashboard/domains/introduction).

Aucun de ces comptes ni réglages n’a été créé ou configuré. Il faut d’abord confirmer qu’un domaine personnalisé avec accès DNS est disponible, puis obtenir une autorisation distincte avant toute création ou configuration de compte SMTP.

## Tests et éléments restant avant publication

La suite `npm test` réussit avec un faux serveur Supabase local. Elle simule inscription, confirmation, profil `pending`, approbation, bannissement, contrôle d’accès admin, RLS, CORS et refus des appels API IA sans session ou après bannissement. `node --check`, parsing JSON, `git diff --check` et vérification des références HTML réussissent également.

La migration a été appliquée à la base réelle et sa configuration a été contrôlée en lecture seule. Le fichier pgTAP n’a pas été exécuté : `psql` et `pg_prove` ne sont pas présents localement et l’extension pgTAP n’est pas installée dans le projet. Les tests ne valident pas l’envoi d’un vrai email, un compte admin réel ni la validité du secret Render en exécution. Avant publication, il reste à autoriser et configurer un SMTP gratuit si un domaine est disponible, réaliser un parcours navigateur réel avec des comptes de test autorisés, vérifier les protections et le secret côté serveur sans l’exposer, puis publier seulement si ces contrôles passent sans frais. Toute publication sur `security/gemini-server` peut déclencher automatiquement un déploiement Render; GitHub Pages suit `main`.
