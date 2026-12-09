// Opération « Create » de la ressource Link : action « Create Short Link » (015,
// contracts/connectors.md § Actions, `shared/operations.json` : actions.create_short_link).
//
// Style déclaratif : `POST /links` décrit par le routage de l'opération ; `createLinkPreSend`
// compose le corps (champs vides jamais envoyés, FR-012) et la clé `Idempotency-Key` (R14) ;
// `createLinkPostReceive` traduit les erreurs de l'API, aplatit le lien et, au rejeu, relit le
// lien pour rendre son état actuel (lien supprimé depuis : erreur qui demande une clé unique).
//
// Option « Return Existing Link if Found » (T060, à la place d'une opération « Create or Update »,
// contracts/connectors.md § Recherches) : avant la création, `GET /links?destination=…&per_page=1`
// (avec `destination_match=ignore_utm` quand un champ UTM est rempli : la destination créée
// porterait ces paramètres) ; un lien trouvé, le plus récent, remplace la création : la requête
// devient `GET /links/{id}` (statut 200, et non 201), sortie `created: false`.
import {
	NodeApiError,
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type IN8nHttpFullResponse,
	type INodeExecutionData,
	type INodeProperties,
	type JsonObject,
} from 'n8n-workflow';
import { DateTime } from 'luxon';
import { dedupeKey, text, UTM_PARAMS, type UtmParam } from '../../dedupeKey';
import { apiError, headerValue, jsonBody } from '../../errors';
import { flattenLink } from '../../flatten';
import { searchLinks } from '../../linkRef';
import { lcrsRawRequest } from '../../transport';

const showOnlyForLinkCreate = {
	operation: ['create'],
	resource: ['link'],
};

/** Message du rejeu d'un lien supprimé depuis sa création (`shared/operations.json`). */
export const REPLAY_DELETED_MESSAGE =
	'The link created with these values was deleted: map a unique dedupe key to create a new one.';

/** Champ n8n (dans « Additional Fields ») de chaque paramètre UTM. */
export const UTM_FIELDS: Readonly<Record<UtmParam, keyof CreateLinkInput>> = {
	source: 'utmSource',
	medium: 'utmMedium',
	campaign: 'utmCampaign',
	term: 'utmTerm',
	content: 'utmContent',
};

export const linkCreateDescription: INodeProperties[] = [
	{
		displayName: 'Destination URL',
		name: 'destinationUrl',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'https://example.com/page',
		description: 'Full http or https address the short link redirects to',
		displayOptions: { show: showOnlyForLinkCreate },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: showOnlyForLinkCreate },
		options: [
			{
				displayName: 'Dedupe Key',
				name: 'dedupeKey',
				type: 'string',
				default: '',
				description:
					'Map a unique ID from your source (row ID, post ID). Left empty, identical values within 30 days return the same link.',
			},
			{
				displayName: 'Delete on Expiry',
				name: 'deleteOnExpiry',
				type: 'boolean',
				default: true,
				description: 'Whether to delete the link when it expires (yes by default)',
			},
			{
				displayName: 'Domain Name or ID',
				name: 'domain',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getDomains' },
				default: '',
				description:
					'Active domain of the workspace. Left empty, the default domain of the workspace is used. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Expires At',
				name: 'expiresAt',
				type: 'dateTime',
				default: '',
				description:
					'Date and time of expiry, converted to UTC. Without a time zone, the time zone of the workflow applies.',
			},
			{
				displayName: 'Return Existing Link if Found',
				name: 'returnExisting',
				type: 'boolean',
				default: false,
				description:
					'Whether to return the most recent link already redirecting to this destination URL instead of creating one (compared without utm_* parameters when a UTM field is set)',
			},
			{
				displayName: 'Slug',
				name: 'slug',
				type: 'string',
				default: '',
				placeholder: 'black-friday',
				description:
					'Custom end of the short link (lcrs.fr/black-friday). Left empty, a random slug is chosen.',
			},
			{
				displayName: 'Tags',
				name: 'tags',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				placeholder: 'client=dupont\ncanal=mail',
				description:
					'Key and value pairs, one key=value per line. Keys: lowercase letters, digits, - and _.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Title shown in lcrs.fr (100 characters at most)',
			},
			{
				displayName: 'UTM Campaign',
				name: 'utmCampaign',
				type: 'string',
				default: '',
				description: 'Added to the destination as utm_campaign',
			},
			{
				displayName: 'UTM Content',
				name: 'utmContent',
				type: 'string',
				default: '',
				description: 'Added to the destination as utm_content',
			},
			{
				displayName: 'UTM Medium',
				name: 'utmMedium',
				type: 'string',
				default: '',
				description: 'Added to the destination as utm_medium',
			},
			{
				displayName: 'UTM Source',
				name: 'utmSource',
				type: 'string',
				default: '',
				description: 'Added to the destination as utm_source',
			},
			{
				displayName: 'UTM Term',
				name: 'utmTerm',
				type: 'string',
				default: '',
				description: 'Added to the destination as utm_term',
			},
		],
	},
];

/** Valeurs saisies dans le nœud (« Destination URL » et « Additional Fields »). */
export interface CreateLinkInput {
	destinationUrl?: string;
	dedupeKey?: string;
	deleteOnExpiry?: boolean;
	domain?: string;
	expiresAt?: unknown;
	returnExisting?: boolean;
	slug?: string;
	tags?: string;
	title?: string;
	utmCampaign?: string;
	utmContent?: string;
	utmMedium?: string;
	utmSource?: string;
	utmTerm?: string;
}

/** Saisie refusée avant tout appel (tags mal formés, date illisible, destination vide). */
export class CreateLinkInputError extends Error {}

/** Tags « clé=valeur », un par ligne ; lignes vides ignorées, paire sans valeur non envoyée. */
export function parseTags(value: unknown): Record<string, string> {
	const tags: Record<string, string> = {};
	const raw = text(value);
	if (raw === undefined) {
		return tags;
	}
	raw.split(/\r?\n/).forEach((line, index) => {
		if (line.trim() === '') {
			return;
		}
		const separator = line.indexOf('=');
		const key = separator === -1 ? undefined : text(line.slice(0, separator));
		if (key === undefined) {
			throw new CreateLinkInputError(
				`Tags, line ${index + 1}: "${line.trim()}" is not a key=value pair.`,
			);
		}
		const tagValue = text(line.slice(separator + 1));
		if (tagValue !== undefined) {
			tags[key] = tagValue;
		}
	});
	return tags;
}

/** Heure précédée d'une date et suivie d'un fuseau (`Z`, `+01:00`, `-0500`). */
const WITH_ZONE = /[T\s]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

/**
 * Date d'expiration ramenée en UTC (ISO 8601). Une date sans fuseau (sélecteur de n8n) est lue
 * dans le fuseau du workflow ; une valeur DateTime de Luxon (expression `$now`…) est convertie.
 */
export function toUtcIso(value: unknown, zone: string): string | undefined {
	if (value === undefined || value === null) {
		return undefined;
	}
	let date: DateTime;
	if (DateTime.isDateTime(value)) {
		date = value;
	} else if (value instanceof Date) {
		date = DateTime.fromJSDate(value);
	} else {
		const raw = text(value);
		if (raw === undefined) {
			return undefined;
		}
		date = WITH_ZONE.test(raw) ? DateTime.fromISO(raw, { setZone: true }) : DateTime.fromISO(raw, { zone });
	}
	if (!date.isValid) {
		throw new CreateLinkInputError(
			`Expires At: "${String(value)}" is not a date (ISO 8601 expected, for example 2026-12-31T23:00:00+01:00).`,
		);
	}
	return new Date(date.toMillis()).toISOString();
}

/** Corps de `POST /links` et clé `Idempotency-Key` d'une saisie. */
export function buildCreateLinkRequest(
	input: CreateLinkInput,
	zone: string,
): { body: IDataObject; idempotencyKey: string } {
	const destinationUrl = text(input.destinationUrl);
	if (destinationUrl === undefined) {
		throw new CreateLinkInputError('Destination URL is required.');
	}
	const body: IDataObject = { destination_url: destinationUrl };
	for (const field of ['slug', 'domain', 'title'] as const) {
		const value = text(input[field]);
		if (value !== undefined) {
			body[field] = value;
		}
	}
	const tags = parseTags(input.tags);
	if (Object.keys(tags).length > 0) {
		body.tags = tags;
	}
	const utm: Record<string, string> = {};
	for (const param of UTM_PARAMS) {
		const value = text(input[UTM_FIELDS[param]]);
		if (value !== undefined) {
			utm[param] = value;
		}
	}
	if (Object.keys(utm).length > 0) {
		body.utm = utm;
	}
	const expiresAt = toUtcIso(input.expiresAt, zone);
	if (expiresAt !== undefined) {
		body.expires_at = expiresAt;
	}
	if (typeof input.deleteOnExpiry === 'boolean') {
		body.delete_on_expiry = input.deleteOnExpiry;
	}
	const idempotencyKey = dedupeKey('n8n', {
		destination_url: body.destination_url,
		slug: body.slug,
		domain: body.domain,
		title: body.title,
		tags,
		utm,
		expires_at: body.expires_at,
		delete_on_expiry: body.delete_on_expiry,
		dedupe_key: input.dedupeKey,
	});
	return { body, idempotencyKey };
}

/** Avant l'envoi : corps et clé d'idempotence. */
export async function createLinkPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const input: CreateLinkInput = {
		...(this.getNodeParameter('additionalFields', {}) as CreateLinkInput),
		destinationUrl: this.getNodeParameter('destinationUrl', '') as string,
	};
	let request: { body: IDataObject; idempotencyKey: string };
	try {
		request = buildCreateLinkRequest(input, this.getTimezone());
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: this.getItemIndex() });
	}
	if (input.returnExisting === true) {
		const query: IDataObject = { destination: request.body.destination_url };
		if (request.body.utm !== undefined) {
			query.destination_match = 'ignore_utm';
		}
		const { link } = await searchLinks.call(this, query);
		if (link !== undefined) {
			requestOptions.method = 'GET';
			requestOptions.url = `/links/${encodeURIComponent(String(link.id))}`;
			delete requestOptions.body;
			return requestOptions;
		}
	}
	requestOptions.body = request.body;
	requestOptions.headers = {
		...(requestOptions.headers ?? {}),
		'Idempotency-Key': request.idempotencyKey,
	};
	return requestOptions;
}

/** Vrai si l'option « Return Existing Link if Found » est cochée (sortie `created` ajoutée). */
function returnsExisting(this: IExecuteSingleFunctions): boolean {
	return (this.getNodeParameter('additionalFields', {}) as CreateLinkInput).returnExisting === true;
}

/** Après la réponse : erreur de l'API, lien créé, ou état actuel du lien rejoué. */
export async function createLinkPostReceive(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	const created = jsonBody(response.body) as IDataObject;
	const withCreated = returnsExisting.call(this);
	if (withCreated && response.statusCode === 200) {
		// Lien trouvé par l'option : aucune création.
		return [{ json: { ...flattenLink(created), replayed: false, created: false } }];
	}
	const extra: IDataObject = withCreated ? { created: true } : {};
	if (headerValue(response.headers, 'Idempotent-Replayed') !== 'true') {
		return [{ json: { ...flattenLink(created), replayed: false, ...extra } }];
	}
	// Rejeu : l'API rend la réponse d'origine telle quelle ; le lien a pu changer ou disparaître.
	const current = await lcrsRawRequest.call(this, 'GET', `/links/${encodeURIComponent(String(created.id))}`);
	if (current.statusCode === 404) {
		const deleted = jsonBody(current.body);
		throw new NodeApiError(this.getNode(), (typeof deleted === 'object' && deleted !== null ? deleted : {}) as JsonObject, {
			message: REPLAY_DELETED_MESSAGE,
			description: 'Error code: not_found',
			httpCode: '404',
		});
	}
	if (current.statusCode >= 400) {
		throw apiError(this.getNode(), current.statusCode, current.body, current.headers);
	}
	return [{ json: { ...flattenLink(jsonBody(current.body)), replayed: true, ...extra } }];
}
