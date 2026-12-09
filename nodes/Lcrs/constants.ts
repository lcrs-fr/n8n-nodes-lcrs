// Constantes du connecteur n8n de lcrs.fr (015, research R2, R23).

/** Version du paquet, reprise dans les en-têtes `Lcrs-Integration` et `User-Agent` (les tests la comparent à package.json). */
export const PACKAGE_VERSION = '1.0.0';

/**
 * Adresse de l'API des paquets publiés. Elle est fixée à la construction : `scripts/set-api-base.mjs`
 * la remplace dans `dist/` quand `LCRS_API_BASE` est donnée (recette locale, R23). Jamais lue dans
 * l'environnement à l'exécution, ce que n8n interdit aux nœuds vérifiés.
 */
export const API_BASE = 'https://lcrs.fr/api/v1';

/** Nom de la credential, partagé par le nœud et les appels authentifiés. */
export const CREDENTIAL_NAME = 'lcrsApi';

/** En-têtes de toute requête du connecteur (R2) : origine et version de l'outil. */
export const INTEGRATION_HEADERS = {
	'Lcrs-Integration': `n8n/${PACKAGE_VERSION}`,
	'User-Agent': `lcrs-n8n/${PACKAGE_VERSION}`,
} as const;
