// Opération « Update » de la ressource Link : action « Update Link » (015, contracts/connectors.md
// § Actions, FR-012, `shared/operations.json` : actions.update_link).
//
// Champ « Link » résolu (`resolveLinkId`), puis `PATCH /links/{id}` : champ vide jamais envoyé ;
// tags fusionnés (chaque clé fournie ajoutée ou remplacée, les autres restent), « Remove Tags »
// envoyés à `null` ; « Clear Expiry » envoie `expires_at: null`. Rien à modifier, expiration et
// « Clear Expiry » ensemble, tag à la fois modifié et retiré : erreur avant tout appel.
import {
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type IN8nHttpFullResponse,
	type INodeExecutionData,
	type INodeProperties,
} from 'n8n-workflow';
import { text, UTM_PARAMS } from '../../dedupeKey';
import { apiError, jsonBody } from '../../errors';
import { flattenLink } from '../../flatten';
import { resolveLinkId } from '../../linkRef';
import { CreateLinkInputError, parseTags, toUtcIso, UTM_FIELDS } from './create';
import { linkField } from './linkField';

const showOnlyForLinkUpdate = {
	operation: ['update'],
	resource: ['link'],
};

/** Messages de `shared/operations.json` (actions.update_link), en anglais. */
export const UPDATE_MESSAGES = {
	nothingToUpdate: 'Nothing to update: every field is empty. Fill in at least one value to change.',
	expiryConflict: 'Choose either Expires at or Clear expiry, not both.',
	tagConflict: 'The tag {key} is both set and removed: keep it in one field only.',
} as const;

const utmOption = (param: string, field: string): INodeProperties => ({
	displayName: `UTM ${param.charAt(0).toUpperCase()}${param.slice(1)}`,
	name: field,
	type: 'string',
	default: '',
	description: `Added to the destination as utm_${param}`,
});

export const linkUpdateDescription: INodeProperties[] = [
	linkField(showOnlyForLinkUpdate),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: showOnlyForLinkUpdate },
		options: [
			{
				displayName: 'Clear Expiry',
				name: 'clearExpiry',
				type: 'boolean',
				default: false,
				description: 'Whether to remove the expiry date of the link',
			},
			{
				displayName: 'Destination URL',
				name: 'destinationUrl',
				type: 'string',
				default: '',
				placeholder: 'https://example.com/page',
				description: 'Full http or https address the short link redirects to',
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
				displayName: 'Remove Tags',
				name: 'removeTags',
				type: 'string',
				default: '',
				placeholder: 'canal, client',
				description:
					'Keys of the tags to remove from the link (one per line or separated by commas); the other tags stay',
			},
			{
				displayName: 'Tags',
				name: 'tags',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				placeholder: 'client=dupont\ncanal=mail',
				description:
					'Tags to add or replace, one key=value per line; the other tags of the link stay. Keys: lowercase letters, digits, - and _.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Title shown in lcrs.fr (100 characters at most)',
			},
			utmOption('campaign', 'utmCampaign'),
			utmOption('content', 'utmContent'),
			utmOption('medium', 'utmMedium'),
			utmOption('source', 'utmSource'),
			utmOption('term', 'utmTerm'),
		],
	},
];

/** Valeurs saisies dans « Update Fields ». */
export interface UpdateLinkInput {
	clearExpiry?: boolean;
	destinationUrl?: string;
	expiresAt?: unknown;
	removeTags?: string;
	tags?: string;
	title?: string;
	utmCampaign?: string;
	utmContent?: string;
	utmMedium?: string;
	utmSource?: string;
	utmTerm?: string;
}

/** Corps de `PATCH /links/{id}` d'une saisie. */
export function buildUpdateLinkBody(input: UpdateLinkInput, zone: string): IDataObject {
	const body: IDataObject = {};
	const destination = text(input.destinationUrl);
	if (destination !== undefined) {
		body.destination_url = destination;
	}
	const title = text(input.title);
	if (title !== undefined) {
		body.title = title;
	}
	const tags: Record<string, string | null> = {};
	for (const [key, value] of Object.entries(parseTags(input.tags))) {
		tags[key.toLowerCase()] = value;
	}
	for (const part of String(input.removeTags ?? '').split(/[,\n]/)) {
		const key = text(part)?.toLowerCase();
		if (key === undefined) {
			continue;
		}
		if (typeof tags[key] === 'string') {
			throw new CreateLinkInputError(UPDATE_MESSAGES.tagConflict.replace('{key}', key));
		}
		tags[key] = null;
	}
	if (Object.keys(tags).length > 0) {
		body.tags = tags;
	}
	const utm: Record<string, string> = {};
	for (const param of UTM_PARAMS) {
		const value = text(input[UTM_FIELDS[param] as keyof UpdateLinkInput]);
		if (value !== undefined) {
			utm[param] = value;
		}
	}
	if (Object.keys(utm).length > 0) {
		body.utm = utm;
	}
	const expiresAt = toUtcIso(input.expiresAt, zone);
	if (input.clearExpiry === true && expiresAt !== undefined) {
		throw new CreateLinkInputError(UPDATE_MESSAGES.expiryConflict);
	}
	if (input.clearExpiry === true) {
		body.expires_at = null;
	} else if (expiresAt !== undefined) {
		body.expires_at = expiresAt;
	}
	if (Object.keys(body).length === 0) {
		throw new CreateLinkInputError(UPDATE_MESSAGES.nothingToUpdate);
	}
	return body;
}

/** Avant l'envoi : corps contrôlé d'abord (aucun appel si la saisie est refusée), puis lien résolu. */
export async function updateLinkPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	let body: IDataObject;
	try {
		body = buildUpdateLinkBody(this.getNodeParameter('updateFields', {}) as UpdateLinkInput, this.getTimezone());
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: this.getItemIndex() });
	}
	const id = await resolveLinkId.call(this);
	requestOptions.url = `/links/${encodeURIComponent(id)}`;
	requestOptions.body = body;
	return requestOptions;
}

/** Après la réponse : erreur de l'API, ou lien modifié aplati. */
export async function updateLinkPostReceive(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	return [{ json: flattenLink(jsonBody(response.body)) }];
}
