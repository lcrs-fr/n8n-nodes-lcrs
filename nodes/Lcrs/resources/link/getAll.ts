// Opération « Get Many » de la ressource Link : recherche « Find Link » (015,
// contracts/connectors.md § Recherches, `shared/operations.json` : searches.find_link), sous la
// convention de n8n (filtres, « Return All », « Limit »).
//
// `GET /links` : filtres remplis envoyés (lien court avec ou sans `https://`, tel quel ; slug ;
// destination, avec `destination_match=ignore_utm` si la case est cochée), liens du plus récent au
// plus ancien ; sortie : un élément par lien aplati, avec `matches` (`meta.total`). Aucun lien :
// aucun élément (succès vide). Sans filtre : tous les liens du workspace.
import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { text } from '../../dedupeKey';
import { apiError, jsonBody } from '../../errors';
import { flattenLink } from '../../flatten';
import { lcrsRawRequest } from '../../transport';

const showOnlyForLinkGetAll = {
	operation: ['getAll'],
	resource: ['link'],
};

const MAX_PER_PAGE = 100;

export const linkGetAllDescription: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: showOnlyForLinkGetAll },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { ...showOnlyForLinkGetAll, returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: showOnlyForLinkGetAll },
		options: [
			{
				displayName: 'Destination URL',
				name: 'destinationUrl',
				type: 'string',
				default: '',
				placeholder: 'https://example.com/page',
				description: 'Finds the links redirecting to this address, most recent first',
			},
			{
				displayName: 'Ignore UTM Parameters',
				name: 'ignoreUtm',
				type: 'boolean',
				default: false,
				description: 'Whether to compare the destinations without their utm_* parameters',
			},
			{
				displayName: 'Short URL',
				name: 'shortUrl',
				type: 'string',
				default: '',
				placeholder: 'lcrs.fr/promo',
				description:
					'Short link, such as lcrs.fr/promo, with or without its scheme, on lcrs.fr or a custom domain',
			},
			{
				displayName: 'Slug',
				name: 'slug',
				type: 'string',
				default: '',
				description: 'Current slug of the link, on any domain of the workspace (case ignored)',
			},
		],
	},
];

/** Filtres saisis dans « Filters ». */
export interface FindLinkFilters {
	destinationUrl?: string;
	ignoreUtm?: boolean;
	shortUrl?: string;
	slug?: string;
}

/** Paramètres de recherche de `GET /links` (sans pagination). */
export function findLinkQuery(filters: FindLinkFilters): IDataObject {
	const query: IDataObject = {};
	const shortUrl = text(filters.shortUrl);
	const slug = text(filters.slug);
	const destination = text(filters.destinationUrl);
	if (shortUrl !== undefined) {
		query.short_url = shortUrl;
	}
	if (slug !== undefined) {
		query.slug = slug;
	}
	if (destination !== undefined) {
		query.destination = destination;
		if (filters.ignoreUtm === true) {
			query.destination_match = 'ignore_utm';
		}
	}
	return query;
}

/** Nombre de liens voulus : `Infinity` avec « Return All ». */
function wanted(this: IExecuteSingleFunctions): number {
	if (this.getNodeParameter('returnAll', false) === true) {
		return Infinity;
	}
	return Math.max(1, Number(this.getNodeParameter('limit', 50)));
}

/** Avant l'envoi : filtres et taille de la première page. */
export async function getAllLinksPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const filters = this.getNodeParameter('filters', {}) as FindLinkFilters;
	requestOptions.qs = {
		...(requestOptions.qs ?? {}),
		...findLinkQuery(filters),
		per_page: Math.min(MAX_PER_PAGE, wanted.call(this)),
	};
	return requestOptions;
}

/** Après la réponse : erreur de l'API, ou liens aplatis (pages suivantes lues si besoin). */
export async function getAllLinksPostReceive(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	const limit = wanted.call(this);
	const first = (jsonBody(response.body) ?? {}) as IDataObject;
	const total = Number(((first.meta ?? {}) as IDataObject).total ?? 0);
	const links = Array.isArray(first.data) ? [...(first.data as IDataObject[])] : [];
	const perPage = Math.min(MAX_PER_PAGE, limit);
	const query = findLinkQuery(this.getNodeParameter('filters', {}) as FindLinkFilters);
	for (let page = 2; links.length < Math.min(limit, total) && (page - 1) * perPage < total; page++) {
		const next = await lcrsRawRequest.call(this, 'GET', '/links', { ...query, per_page: perPage, page });
		if (next.statusCode >= 400) {
			throw apiError(this.getNode(), next.statusCode, next.body, next.headers);
		}
		const data = ((jsonBody(next.body) ?? {}) as IDataObject).data;
		if (!Array.isArray(data) || data.length === 0) {
			break;
		}
		links.push(...(data as IDataObject[]));
	}
	return links.slice(0, limit).map((link) => ({ json: { ...flattenLink(link), matches: total } }));
}
