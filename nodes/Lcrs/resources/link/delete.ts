// Opération « Delete » de la ressource Link : action « Delete Link » (015, contracts/connectors.md
// § Actions, FR-013). Sortie : `{ id, deleted: true }`.
//
// - Identifiant : la requête du routage est `DELETE /links/{id}`.
// - Lien court ou slug : la requête du routage est la recherche (`GET /links?…&per_page=1`), puis
//   `deleteLinkPostReceive` contrôle la correspondance (introuvable, slug ambigu) et envoie
//   `DELETE /links/{id}` : l'identifiant du lien supprimé est ainsi connu pour la sortie.
import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { apiError, jsonBody } from '../../errors';
import { linkRefParameter, uniqueLink } from '../../linkRef';
import { lcrsRawRequest } from '../../transport';
import { linkField } from './linkField';

const showOnlyForLinkDelete = {
	operation: ['delete'],
	resource: ['link'],
};

export const linkDeleteDescription: INodeProperties[] = [linkField(showOnlyForLinkDelete)];

/** Avant l'envoi : suppression directe (identifiant) ou recherche du lien. */
export async function deleteLinkPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const ref = linkRefParameter.call(this);
	if (ref.kind === 'id') {
		requestOptions.method = 'DELETE';
		requestOptions.url = `/links/${encodeURIComponent(ref.value)}`;
	} else {
		requestOptions.method = 'GET';
		requestOptions.url = '/links';
		requestOptions.qs = { ...(requestOptions.qs ?? {}), [ref.kind]: ref.value, per_page: 1 };
	}
	return requestOptions;
}

/** Après la réponse : erreur de l'API ; après une recherche, suppression du lien trouvé. */
export async function deleteLinkPostReceive(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	const ref = linkRefParameter.call(this);
	if (ref.kind === 'id') {
		return [{ json: { id: ref.value, deleted: true } }];
	}
	const body = (jsonBody(response.body) ?? {}) as IDataObject;
	const data = Array.isArray(body.data) ? (body.data as IDataObject[]) : [];
	const total = Number(((body.meta ?? {}) as IDataObject).total ?? data.length);
	const id = String(uniqueLink.call(this, ref.value, data[0], total).id);
	const deleted = await lcrsRawRequest.call(this, 'DELETE', `/links/${encodeURIComponent(id)}`);
	if (deleted.statusCode >= 400) {
		throw apiError(this.getNode(), deleted.statusCode, deleted.body, deleted.headers);
	}
	return [{ json: { id, deleted: true } }];
}
