// Appels authentifiés de l'API hors du routage déclaratif (liste des domaines, relecture d'un lien
// rejoué, abonnements et exemples du déclencheur) : mêmes en-têtes que le nœud, erreurs de l'API
// traduites par `apiError()`.
import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IN8nHttpFullResponse,
	IWebhookFunctions,
} from 'n8n-workflow';
import { API_BASE, CREDENTIAL_NAME, INTEGRATION_HEADERS } from './constants';
import { apiError, jsonBody } from './errors';

type LcrsFunctions = IExecuteSingleFunctions | ILoadOptionsFunctions | IHookFunctions | IWebhookFunctions;

/** Réponse complète, statut d'erreur compris (jamais levé ici). */
export async function lcrsRawRequest(
	this: LcrsFunctions,
	method: IHttpRequestMethods,
	path: string,
	qs: IDataObject = {},
	body?: IDataObject,
): Promise<IN8nHttpFullResponse> {
	return (await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL_NAME, {
		method,
		baseURL: API_BASE,
		url: path,
		qs,
		headers: {
			Accept: 'application/json',
			...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
			...INTEGRATION_HEADERS,
		},
		...(body !== undefined ? { body } : {}),
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as IN8nHttpFullResponse;
}

/** Corps d'une réponse réussie ; une réponse d'erreur lève `NodeApiError` avec le message de l'API. */
export async function lcrsApiRequest(
	this: LcrsFunctions,
	method: IHttpRequestMethods,
	path: string,
	qs: IDataObject = {},
): Promise<unknown> {
	const response = await lcrsRawRequest.call(this, method, path, qs);
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	return jsonBody(response.body);
}
