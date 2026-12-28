# AoutfIA — vérifications confidentialité avant publication

**État : brouillons locaux pour examen, non prêts à publier.** Le projet Supabase AoutfIA a été examiné en lecture seule au niveau des métadonnées et du schéma, sans consulter les lignes de comptes. Aucun changement distant, aucune migration appliquée et aucun déploiement. Les inscriptions publiques restent désactivées tant que le parcours complet d’e-mail de confirmation n’a pas réussi. Le worktree contient aussi des changements locaux d’authentification et de sécurité préparés auparavant ; ils ne doivent pas être publiés avec ces brouillons sans l’autorisation et les vérifications déjà requises.

## Fichiers concernés

- `confidentialite.html` — notice de travail décrivant les données et flux visibles dans le code local, avec décisions manquantes signalées.
- `cookies.html` — inventaire de travail des cookies, du stockage local, de la session, du cache et de la géolocalisation.
- `cookie-consent.js` — bandeau informatif chargé sur l’application et la page d’administration ; fermeture mémorisée par cookie de première partie, sans consentement fictif à des traceurs.
- `legal.css` — styles autonomes des pages d’information, sans ressources externes.
- `index.html`, `auth.js`, `pwa-install.js`, `manifest.json`, `icons/`, `admin.html`, `app.js`, `wardrobe-storage.js`, `style.css`, `server.js` et `sw.js` — expérience locale, installation PWA, contrôle d’âge, contrôles de stockage, routes et cache.
- `tests/age-gate.test.js`, `tests/pwa-install.test.js`, `tests/cookie-consent.test.js` et `tests/auth-integration.test.js` — tests comportementaux de la déclaration 15+, de l’installation PWA, du cookie et des routes/notices.

## Ce que le code local examiné fait

- La garde-robe est stockée dans `localStorage` sous `outfia_wardrobe_<identifiant-du-compte>`. La clé sépare les comptes, mais ne chiffre pas les données et ne protège pas contre une personne utilisant le même profil de navigateur ou le même appareil. Photos compressées et descriptions y restent jusqu’à leur effacement ou à la suppression des données du site ; aucune expiration applicative n’est définie.
- L’interface permet l’export JSON local et l’effacement de la garde-robe du compte actuellement ouvert sur cet appareil. La commande n’efface ni les données d’autres comptes, ni l’ancienne garde-robe sans identifiant, ni un compte distant ou des données déjà transmises à des fournisseurs. L’ancienne clé n’est pas importée automatiquement.
- Lors de l’ajout d’un vêtement, la photo compressée va au serveur AoutfIA sur Render, puis à Cloudflare Workers AI pour analyse ; le résultat et la photo restent dans la garde-robe locale. Lors d’une suggestion de tenue, le serveur transmet à Cloudflare Workers AI le contexte saisi, les descriptions des vêtements et un résumé météo. Les photos ne sont pas jointes à cette demande.
- La météo ne se charge pas automatiquement. Après le clic de l’utilisateur et si la permission du navigateur est accordée, les coordonnées sont transmises à Open-Meteo. Le code examiné ne transmet pas les coordonnées dans la demande de génération de tenue.
- Supabase Auth conserve la session dans le stockage local et la renouvelle automatiquement ; l’application ne fixe pas de durée de session. Le code examiné n’offre pas de commande de suppression distante du compte.
- Le service worker met en cache des ressources statiques, pas la garde-robe ni les réponses API. La bibliothèque cliente Supabase est chargée depuis jsDelivr.
- La page d’accueil propose « Installer l’app » : invitation native sur les navigateurs compatibles, instructions « Partager → Ajouter à l’écran d’accueil » sur iPhone/iPad, manifeste et icônes PWA locales. Cela installe la version web sur l’appareil; ce n’est ni un APK ni une application publiée dans un store.
- Le bandeau mémorise uniquement sa fermeture dans le cookie de première partie `outfia_info_banner_closed` pendant 180 jours (`Max-Age=15552000`). Il pose `Path=/`, `SameSite=Lax` et `Secure` en HTTPS ; il n’a pas d’attribut `Domain` ni `HttpOnly` (le JavaScript le lit). « Compris » ne signifie pas accepter ou refuser des traceurs facultatifs.
- Le bandeau porte l’ancre réelle `#preferences-cookies`. Il peut être rouvert par le bouton ajouté au pied de page de l’application et de l’administration, ou par le lien `./#preferences-cookies` depuis les notices. L’ancre force sa réouverture même si le cookie indique qu’il avait été fermé.
- Aucun outil d’analytique ou de publicité n’a été repéré dans le code local examiné. Cela ne prouve pas l’absence de traceurs tiers ou optionnels sur le site publié : audit de la version déployée requis.

## À décider ou vérifier avant publication

1. **Responsable et contact :** renseigner l’identité du responsable, un moyen de contact opérationnel et, s’il y a lieu, les coordonnées du DPO.
2. **Finalités et bases légales :** déterminer la base légale de chaque finalité, les données requises ou facultatives et les conséquences d’un refus.
3. **Destinataires et contrats :** confirmer le rôle et la configuration de Supabase, Render, Cloudflare, Open-Meteo, GitHub Pages et jsDelivr ; vérifier les sous-traitants ultérieurs et les accords réellement applicables.
4. **Régions et transferts :** établir les lieux d’hébergement et d’accès, les éventuels transferts hors EEE et les garanties contractuelles, à partir des paramètres et contrats AoutfIA. Les pages publiques des fournisseurs ne suffisent pas.
5. **Conservation :** fixer des durées ou critères pour comptes, profils, journaux, requêtes et contenus IA, sessions, sauvegardes et données locales. Les durées des fournisseurs ne sont pas établies par le code local.
6. **Traceurs réels :** auditer le site publié dans les navigateurs, les cookies, `localStorage`, Cache Storage, requêtes et réponses réseau, en-têtes et intégrations tierces. Qualifier chaque opération avant de conclure si un consentement est nécessaire ou si un choix de traceurs facultatifs doit être ajouté.
7. **Données locales et effacement :** définir et tester une méthode simple pour retirer l’ancienne garde-robe sans identifiant, distincte de l’effacement par compte. Expliquer qu’un effacement local n’est pas une suppression distante.
8. **Droits et suppression de compte :** fournir un canal et une procédure opérationnelle pour les demandes de droits et l’effacement du compte/données chez les services concernés ; le code local n’a pas de commande de suppression distante. La lecture seule du projet a confirmé qu’il n’y a pas de table de demandes; l’administration ne traite que les comptes. Un formulaire privé réellement utilisable nécessiterait une table dédiée avec RLS refusant l’accès direct aux clients, des routes serveur protégées, une interface de consultation réservée à l’adulte, des tests, une durée de conservation et un moyen de réponse. La migration et les routes sont à préparer seulement après autorisation distincte; l’identité admin de l’adulte et son accès effectif restent à établir. Le formulaire ne remplace pas l’identité et les informations de contact à fournir dans la notice.
9. **Âge :** la règle est fixée : les comptes sont réservés aux personnes âgées d’au moins 15 ans. La case locale et les garde-fous JavaScript exigent une déclaration avant inscription, connexion ou reprise d’une session ; aucune date de naissance n’est demandée, transmise ou enregistrée. Les tests restent côté interface : ils ne prouvent pas l’âge et n’empêchent pas un appel direct à Supabase. L’inspection du schéma a trouvé seulement le trigger `AFTER INSERT/UPDATE` qui synchronise le profil, sans contrôle d’âge; aucun contrôle n’a été activé. La documentation Supabase décrit un hook « Before User Created » pour refuser une inscription sans déclaration et un hook « Custom Access Token » pour refuser l’émission d’un jeton/session sans la déclaration. Leur activation, leurs fonctions et les tests réels exigent des modifications distantes; aucune n’a été faite. Une auto-déclaration serveur ne constitue pas une vérification indépendante de l’âge. Les exigences applicables aux utilisateurs mineurs restent à vérifier avant publication. Ne pas pousser ni publier avant autorisation, mise en œuvre puis tests serveur positifs et négatifs.
10. **Publication et présentation :** faire réviser les brouillons, remplacer les marqueurs « À COMPLÉTER », tester le rendu et l’accessibilité sur mobile/ordinateur, vérifier routes, CSP et liens sur le domaine de publication, puis retirer l’avertissement de brouillon seulement après approbation. Les pages portent `noindex`, ce qui ne remplace pas ces étapes.

## Vérifications locales effectuées

- `npm test` : **16 tests réussis, 0 échec**, dont quatre tests simulés du contrôle 15+ côté interface et quatre tests de la PWA (manifeste/icônes, invite native, instructions iOS, masquage en mode installé). L’intégration vérifie aussi la disponibilité locale des fichiers PWA. Le test d’inscription contrôle que ni attestation ni date de naissance ne sont envoyées dans l’appel simulé; aucun test serveur de l’attestation 15+ n’existe encore.
- `node --check auth.js`, `node --check tests/age-gate.test.js`, `node --check tests/auth-integration.test.js`, ainsi que les vérifications précédentes de `cookie-consent.js`, `app.js` et `server.js` : réussis.
- `git diff --check` : réussi.
- Le test d’intégration démarre le serveur local et reçoit les pages légales et ressources PWA. La prévisualisation locale montre la case 15+, le bouton d’installation et le bandeau cookies. Supabase étant volontairement non configuré, les champs y sont désactivés : ce n’est pas un essai d’inscription réel. Aucun test du site déployé ni audit réseau de production n’a été effectué.

## Sources de référence

Les liens ci-dessous sont des références générales ; ils ne prouvent pas les paramètres particuliers ni les engagements contractuels du projet AoutfIA.

- [CNIL — information des personnes et transparence](https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence)
- [CNIL — droits des personnes sur leurs données](https://www.cnil.fr/fr/passer-laction/les-droits-des-personnes-sur-leurs-donnees)
- [CNIL — cookies et traceurs : que dit la loi ?](https://www.cnil.fr/fr/cookies-et-autres-traceurs/que-dit-la-loi)
- [CNIL — mise en conformité cookies et traceurs](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/comment-mettre-mon-site-web-en-conformite)
- [CNIL — consentement parental pour les moins de 15 ans](https://www.cnil.fr/fr/recommandation-4-rechercher-le-consentement-dun-parent-pour-les-mineurs-de-moins-de-15-ans)
- [Supabase — politique de confidentialité](https://supabase.com/privacy) · [sessions Auth](https://supabase.com/docs/guides/auth/sessions) · [RGPD et conformité](https://supabase.com/docs/guides/security/gdpr-compliance)
- [Supabase — hook Before User Created](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) · [Custom Access Token Hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook)
- [Cloudflare — utilisation des données par Workers AI](https://developers.cloudflare.com/workers-ai/platform/data-usage/)
- [Open-Meteo — conditions et confidentialité](https://open-meteo.com/en/terms)
- [Render — confidentialité](https://render.com/privacy) · [journaux](https://render.com/docs/logging)
- [GitHub — déclaration de confidentialité](https://docs.github.com/site-policy/privacy-policies/github-privacy-statement)
- [jsDelivr — politique de confidentialité](https://www.jsdelivr.com/terms/privacy-policy)
