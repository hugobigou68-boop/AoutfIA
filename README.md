# AoutfIA

Application web mobile de garde-robe et de suggestions de tenues. Le backend Node envoie les demandes à Cloudflare Workers AI avec le modèle Gemma 4 26B A4B. Le jeton Cloudflare reste côté serveur; aucun secret n’est demandé ni conservé dans le navigateur.

## Démarrer le serveur

Il faut Node.js 20 ou plus récent. Le backend utilise deux variables d’environnement :

- `CLOUDFLARE_ACCOUNT_ID` : identifiant du compte Cloudflare;
- `CLOUDFLARE_AUTH_TOKEN` : jeton Cloudflare autorisé pour Workers AI.

Crée un jeton avec les permissions Workers AI indiquées dans le [guide REST officiel](https://developers.cloudflare.com/workers-ai/get-started/rest-api/). Ajoute l’identifiant et le jeton uniquement dans l’environnement du serveur, puis lance `npm start`. Ne colle jamais le jeton dans les fichiers du dépôt, le code du navigateur, une URL ou un commit.

Le serveur appelle le point [Chat Completions compatible OpenAI](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) de Cloudflare (`ai/v1/chat/completions`) avec l’en-tête `Authorization: Bearer` et le modèle `@cf/google/gemma-4-26b-a4b-it`. La réponse est demandée au format JSON objet et le raisonnement est désactivé pour réserver le budget à la réponse finale. Pour l’analyse d’un vêtement, l’image est transmise comme bloc `image_url` avec un Data URI base64 dans le contenu du message utilisateur. Pour les suggestions de tenues, il n’envoie que les informations textuelles de la garde-robe, de la météo et du contexte.

## Quota et données

Workers AI inclut une allocation gratuite de **10 000 Neurons par jour**, réinitialisée à 00:00 UTC. Le nombre de requêtes possibles dépend de la taille des images, des prompts et des réponses. Une fois l’allocation atteinte sur le plan Workers Free, les requêtes IA échouent jusqu’au prochain rétablissement du quota; il n’y a pas de dépassement facturé automatiquement sur ce plan. L’utilisation au-delà du quota nécessite le plan Workers Paid et est facturée selon le [barème officiel](https://developers.cloudflare.com/workers-ai/platform/pricing/).

La fiche officielle du modèle [Gemma 4 26B A4B](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) indique la prise en charge de la vision, une fenêtre de contexte de 256 000 tokens et le zéro data retention. Les photos transmises pour analyse sont envoyées à Cloudflare; les vêtements ajoutés à la garde-robe restent enregistrés dans le stockage local du navigateur.

## Protections incluses

- Aucun champ de jeton Cloudflare dans l’interface; les appels au fournisseur partent uniquement du backend.
- Limites de taille et validation des entrées; formats d’image limités à JPEG, PNG et WebP.
- Limite de 15 appels IA par minute et par adresse IP, vérification d’origine navigateur, délai maximal et erreurs publiques génériques.
- En-têtes HTTP de sécurité, dont une Content Security Policy; les textes de l’IA sont affichés comme du texte et non interprétés comme du HTML.
- Les photos sont redimensionnées et compressées dans le navigateur avant envoi.

## Déploiement Render

Le fichier `render.yaml` décrit un service Web Node gratuit dans la région de Francfort, lié à la branche `security/gemini-server`. Le front reste sur GitHub Pages; `FRONTEND_ORIGIN` autorise uniquement `https://hugobigou68-boop.github.io` pour les appels navigateur CORS. Les variables `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_AUTH_TOKEN` doivent être configurées uniquement dans l’environnement du service Render. Le frontend utilise `https://aoutfia.onrender.com` depuis GitHub Pages et une API sur la même origine en local. Vérifie les deux routes après tout déploiement.

Le service Render Free s’endort après 15 minutes sans requête et peut mettre environ une minute à redémarrer. Render recommande ce plan pour les projets personnels et tests, pas pour la production.

### Diagnostic Supabase temporaire

Le diagnostic est désactivé par défaut. Pour une vérification ponctuelle, `SUPABASE_CONFIG_DIAGNOSTICS=1` le lance au démarrage du serveur. Il ne crée aucune route publique : il vérifie la présence des variables et, seulement si l’URL HTTPS correspond au projet AoutfIA attendu, envoie deux requêtes `GET /auth/v1/settings` sans lire de comptes ni de lignes de table. Les logs ne contiennent que des booléens (présence, résultat des sondes et configuration suffisante). Aucune valeur d’URL, d’e-mail ou de clé, aucun corps de réponse ni détail d’erreur n’est journalisé. Après un futur diagnostic, désactive le drapeau pour éviter les sondes aux redémarrages suivants.

Sur Render, le serveur utilise `True-Client-IP` ou `CF-Connecting-IP` pour séparer les limites par adresse. N’y configure pas `TRUST_PROXY=1` : `X-Forwarded-For` peut contenir une valeur fournie par l’appelant. Pour un autre hébergeur, n’active `TRUST_PROXY=1` que si son proxy de confiance nettoie cet en-tête.

## Avant de publier

La limitation de débit est en mémoire et disparaît au redémarrage. Le CORS ne bloque pas les clients non navigateur : le service est public et peut consommer le quota Workers AI; surveille le quota Cloudflare. Pour plusieurs instances, ajoute une limitation côté hébergeur ou un stockage partagé. La fiabilité des en-têtes IP doit être vérifiée pour l’hébergement utilisé.
