# AoutfIA

Application web mobile de garde-robe et de suggestions de tenues. Les analyses Gemini passent par `server.js` : la clé n’est plus demandée ni conservée dans le navigateur.

## Démarrer le serveur

Il faut Node.js 20 ou plus récent et une clé Gemini configurée dans l’environnement du serveur sous le nom `GEMINI_API_KEY`.

Dans un hébergeur, ajoute `GEMINI_API_KEY` dans son espace de variables d’environnement/secrets, puis démarre l’application avec `npm start`. Ne colle jamais la valeur dans les fichiers du dépôt, dans le code du navigateur, dans une URL ou dans un commit. Le serveur transmet la clé à Google dans l’en-tête `x-goog-api-key`.

GitHub Pages ne peut héberger que les fichiers statiques et ne peut pas exécuter ce backend. Choisis un hébergement qui exécute un serveur Node et qui permet de définir un secret d’environnement. La clé n’est protégée qu’une fois le site servi par ce backend.

Pour un usage local, définis `GEMINI_API_KEY` dans l’environnement de ton terminal ou de ton éditeur avant de lancer `npm start`; ne crée pas un fichier contenant la vraie clé dans le dépôt.

## Protections incluses

- Aucun champ de clé Gemini dans l’interface et suppression au démarrage de l’ancienne clé éventuellement enregistrée dans `localStorage`.
- Requêtes Gemini uniquement depuis le serveur; limites de taille et validation des entrées; formats d’image limités à JPEG, PNG et WebP.
- Limite de 15 appels IA par minute et par adresse IP, vérification d’origine navigateur, délai maximal pour Gemini et erreurs publiques génériques.
- En-têtes HTTP de sécurité, dont une Content Security Policy; les textes de l’IA sont affichés comme du texte et non interprétés comme du HTML.
- Les photos sont redimensionnées et compressées dans le navigateur avant envoi. Elles sont envoyées à Google Gemini pour analyse; les vêtements restent enregistrés dans le stockage local du navigateur.

## Avant de publier

La limitation de débit incluse est en mémoire, sur une seule instance Node. Pour plusieurs instances ou un service sans serveur, active aussi une limitation côté hébergeur ou ajoute un stockage partagé (par exemple Redis); la limite locale ne remplace pas ces contrôles. `TRUST_PROXY=1` n’est à activer que si l’hébergeur est un proxy de confiance qui renseigne `X-Forwarded-For`.

Dans Google AI Studio / Google Cloud, restreins la clé à l’API Gemini si cette option est disponible et active des alertes de consommation. Si la clé a déjà été saisie dans une version publique de l’application, remplace-la dans la console Google avant de configurer le secret du serveur.
