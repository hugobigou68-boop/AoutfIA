# AoutfIA

Application web mobile de garde-robe et de suggestions de tenues. Les analyses Gemini passent par `server.js` : la clé n’est plus demandée ni conservée dans le navigateur.

## Démarrer le serveur

Il faut Node.js 20 ou plus récent et une clé Gemini configurée dans l’environnement du serveur sous le nom `GEMINI_API_KEY`.

Dans un hébergeur, ajoute `GEMINI_API_KEY` dans son espace de variables d’environnement/secrets, puis démarre l’application avec `npm start`. Ne colle jamais la valeur dans les fichiers du dépôt, dans le code du navigateur, dans une URL ou dans un commit. Le serveur transmet la clé à Google dans l’en-tête `x-goog-api-key`.

GitHub Pages héberge les fichiers statiques mais ne peut pas exécuter ce backend. Le navigateur doit appeler le serveur Node pour que la clé reste côté serveur.

Pour un usage local, définis `GEMINI_API_KEY` dans l’environnement de ton terminal ou de ton éditeur avant de lancer `npm start`; ne crée pas un fichier contenant la vraie clé dans le dépôt.

## Protections incluses

- Aucun champ de clé Gemini dans l’interface et suppression au démarrage de l’ancienne clé éventuellement enregistrée dans `localStorage`.
- Requêtes Gemini uniquement depuis le serveur; limites de taille et validation des entrées; formats d’image limités à JPEG, PNG et WebP.
- Limite de 15 appels IA par minute et par adresse IP, vérification d’origine navigateur, délai maximal pour Gemini et erreurs publiques génériques.
- En-têtes HTTP de sécurité, dont une Content Security Policy; les textes de l’IA sont affichés comme du texte et non interprétés comme du HTML.
- Les photos sont redimensionnées et compressées dans le navigateur avant envoi. Elles sont envoyées à Google Gemini pour analyse; les vêtements restent enregistrés dans le stockage local du navigateur.

## Déploiement Render

Le fichier `render.yaml` décrit un service Web Node gratuit dans la région de Francfort, lié à la branche `security/gemini-server`. Le front reste sur GitHub Pages; `FRONTEND_ORIGIN` autorise uniquement `https://hugobigou68-boop.github.io` pour les appels navigateur CORS. Au premier déploiement Blueprint, Render demande `GEMINI_API_KEY`; sa valeur doit être saisie uniquement dans le tableau de bord, jamais dans GitHub. Après création du service, renseigne son origine HTTPS publique dans la constante `API_BASE_URL` de `app.js`, puis vérifie les deux routes avant de mettre à jour le site. Une valeur vide signifie que l’API est sur la même origine, utile en local, mais ne fonctionne pas depuis GitHub Pages.

Le service Free s’endort après 15 minutes sans requête et peut mettre environ une minute à redémarrer. Render recommande ce plan pour les projets personnels et tests, pas pour la production.

Sur Render, le serveur utilise `True-Client-IP` ou `CF-Connecting-IP` pour séparer les limites par adresse. N’y configure pas `TRUST_PROXY=1` : `X-Forwarded-For` peut contenir une valeur fournie par l’appelant. Pour un autre hébergeur, n’active `TRUST_PROXY=1` que si son proxy de confiance nettoie cet en-tête.

## Avant de publier

La limitation de débit est en mémoire et disparaît au redémarrage. Le CORS ne bloque pas les clients non navigateur : le service est public et peut consommer le quota Gemini; configure des limites et alertes de consommation chez Google. Pour plusieurs instances, ajoute une limitation côté hébergeur ou un stockage partagé. Vérifie aussi le traitement des en-têtes IP et l’absence d’accès direct contournant le proxy avant publication.

Dans Google AI Studio / Google Cloud, restreins la clé à l’API Gemini si cette option est disponible et active des alertes de consommation. Si la clé a déjà été saisie dans une version publique de l’application, remplace-la dans la console Google avant de configurer le secret du serveur.
