// Déclencheur n8n de lcrs.fr (015, T044, R4, R9, R13, contracts/connectors.md § Déclencheurs) :
// un webhook de lcrs.fr par nœud, abonné à un seul événement.
//
// - `checkExists` : vrai seulement si l'abonnement gardé vise l'adresse actuelle du nœud, avec le
//   même événement et le même seuil, et si `GET /webhooks/{id}` rend `200` (`404` : à recréer).
//   L'adresse rendue par l'API n'est jamais relue : elle est masquée hors de la création (R33).
// - `create` : supprime d'abord l'ancien abonnement gardé (`404` = succès), puis `POST /webhooks` ;
//   identifiant, adresse, secret, événement et seuil gardés dans `getWorkflowStaticData('node')`.
//   Un refus lève `NodeApiError` avec le message de l'API ; une adresse refusée (pas en https, pas
//   publique) ajoute l'explication de l'instance auto-hébergée.
// - `delete` : `DELETE /webhooks/{id}`, `404` = succès ; abonnement choisi par l'adresse du nœud
//   (n8n appelle `delete` en mode `internal` pour un test comme pour le workflow actif).
// - `webhook()` : signature vérifiée sur le corps brut, `401` pour un envoi faux ou périmé ;
//   `webhook.test` et types étrangers acceptés sans données ; l'événement aplati sinon.
//
// Abonnements de test et de production gardés séparément (`test` pour l'écoute de l'éditeur,
// `live` pour le workflow actif) : l'écoute d'un test ne supprime jamais l'abonnement du workflow
// actif. Option « Use Sample Event » : pendant l'écoute d'un test, lcrs.fr envoie aussitôt un
// `webhook.test` signé (`POST /webhooks/{id}/test-events`), et sa réception rend les exemples de
// `GET /webhook-samples` (R9) au lieu d'attendre un événement réel. Rangée dans la collection
// « Options » depuis la 1.0.2 (règle `non-required-fields-in-collection` du scanner de n8n).
import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';
import { CREDENTIAL_NAME } from '../Lcrs/constants';
import { apiError, headerValue, jsonBody, subscribeError } from '../Lcrs/errors';
import { acceptsEvent, flattenEvent, IGNORED_EVENT_TYPES, triggerOf, TRIGGERS } from '../Lcrs/event';
import { SIGNATURE_HEADER, verifySignature } from '../Lcrs/signature';
import { lcrsRawRequest } from '../Lcrs/transport';

const THRESHOLD_EVENT = 'link.click_threshold';
const LABEL_MAX_LENGTH = 100;

/** Abonnement gardé, par usage (`test` : écoute de l'éditeur ; `live` : workflow actif). */
interface Subscription extends IDataObject {
	webhookId: string;
	webhookUrl: string;
	secret: string;
	event: string;
	threshold: number | null;
}

type Slot = 'test' | 'live';

function slotOf(mode: string): Slot {
	return mode === 'manual' ? 'test' : 'live';
}

/**
 * Usage de l'abonnement à supprimer. n8n appelle `delete` en mode `internal` aussi bien à la fin de
 * l'écoute d'un test qu'à l'arrêt du workflow actif (relevé à la recette T046 avec n8n 3.4) : le
 * mode ne les distingue pas, l'adresse du nœud si (`/webhook-test/…` pour un test). À défaut
 * d'adresse reconnue, l'usage suit le mode.
 */
function slotToDelete(data: IDataObject, mode: string, url: string | undefined): Slot {
	for (const slot of ['test', 'live'] as const) {
		const stored = storedSubscription(data, slot);
		if (stored !== undefined && url !== undefined && stored.webhookUrl === url) {
			return slot;
		}
	}
	return slotOf(mode);
}

function storedSubscription(data: IDataObject, slot: Slot): Subscription | undefined {
	const value = data[slot];
	return typeof value === 'object' && value !== null && typeof (value as IDataObject).webhookId === 'string'
		? (value as Subscription)
		: undefined;
}

/** Événement et seuil choisis dans le nœud. */
function chosen(context: IHookFunctions | IWebhookFunctions): { event: string; threshold: number | null } {
	const event = String(context.getNodeParameter('event'));
	return { event, threshold: event === THRESHOLD_EVENT ? Number(context.getNodeParameter('threshold')) : null };
}

/** Libellé du webhook : nom du workflow, sinon « n8n — New Link » ; 100 caractères au plus. */
export function webhookLabel(workflowName: string | undefined, event: string): string {
	const name = workflowName?.trim();
	const label = name !== undefined && name !== '' ? name : `n8n — ${triggerOf(event)?.name ?? event}`;
	return label.slice(0, LABEL_MAX_LENGTH);
}

/** Supprime l'abonnement `id` ; `404` (déjà supprimé) compte comme un succès. */
async function unsubscribe(this: IHookFunctions, id: string): Promise<void> {
	const response = await lcrsRawRequest.call(this, 'DELETE', `/webhooks/${encodeURIComponent(id)}`);
	if (response.statusCode >= 400 && response.statusCode !== 404) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
}

/** Option « Use Sample Event » de la collection « Options » (fausse si absente). */
function useSampleEvent(this: IHookFunctions | IWebhookFunctions): boolean {
	const options = this.getNodeParameter('options', {}) as IDataObject;
	return options.useSampleEvent === true;
}

export class LcrsTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'lcrs.fr Trigger',
		name: 'lcrsTrigger',
		icon: { light: 'file:lcrs.svg', dark: 'file:lcrs.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow on lcrs.fr events: links created, updated, deleted, expired or moderated, destinations down or back up, click thresholds',
		defaults: {
			name: 'lcrs.fr Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: CREDENTIAL_NAME,
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				required: true,
				options: TRIGGERS.map((trigger) => ({
					name: trigger.name,
					value: trigger.event,
					description: trigger.description,
				})),
				default: 'link.created',
			},
			{
				displayName: 'Threshold',
				name: 'threshold',
				type: 'number',
				required: true,
				typeOptions: {
					minValue: 1,
					maxValue: 100000000,
					numberPrecision: 0,
				},
				displayOptions: {
					show: {
						event: [THRESHOLD_EVENT],
					},
				},
				default: 1000,
				description: 'Number of clicks (1 to 100,000,000) that triggers the workflow',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Use Sample Event',
						name: 'useSampleEvent',
						type: 'boolean',
						default: false,
						description:
							'Whether listening for a test event returns sample events from lcrs.fr (your latest matching links, or a fictitious one) right away instead of waiting for a real event',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const slot = slotOf(this.getMode());
				const stored = storedSubscription(data, slot);
				if (stored === undefined) {
					return false;
				}
				const { event, threshold } = chosen(this);
				if (stored.webhookUrl !== this.getNodeWebhookUrl('default') || stored.event !== event || stored.threshold !== threshold) {
					// Autre adresse, autre événement ou autre seuil : `create` remplace l'abonnement.
					return false;
				}
				const response = await lcrsRawRequest.call(this, 'GET', `/webhooks/${encodeURIComponent(stored.webhookId)}`);
				if (response.statusCode === 404) {
					delete data[slot];
					return false;
				}
				if (response.statusCode >= 400) {
					throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
				}
				return true;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const slot = slotOf(this.getMode());
				const previous = storedSubscription(data, slot);
				if (previous !== undefined) {
					await unsubscribe.call(this, previous.webhookId);
					delete data[slot];
				}
				const webhookUrl = this.getNodeWebhookUrl('default') ?? '';
				const { event, threshold } = chosen(this);
				const body: IDataObject = {
					url: webhookUrl,
					label: webhookLabel(this.getWorkflow().name, event),
					events: [event],
				};
				if (threshold !== null) {
					body.click_thresholds = [threshold];
				}
				const response = await lcrsRawRequest.call(this, 'POST', '/webhooks', {}, body);
				if (response.statusCode >= 400) {
					throw subscribeError(this.getNode(), response.statusCode, response.body, response.headers);
				}
				const created = jsonBody(response.body) as IDataObject;
				const subscription: Subscription = {
					webhookId: String(created.id),
					webhookUrl,
					secret: String(created.secret),
					event,
					threshold,
				};
				data[slot] = subscription;
				if (slot === 'test' && useSampleEvent.call(this)) {
					const test = await lcrsRawRequest.call(this, 'POST', `/webhooks/${encodeURIComponent(subscription.webhookId)}/test-events`);
					if (test.statusCode >= 400) {
						throw apiError(this.getNode(), test.statusCode, test.body, test.headers);
					}
				}
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const slot = slotToDelete(data, this.getMode(), this.getNodeWebhookUrl('default'));
				const stored = storedSubscription(data, slot);
				if (stored !== undefined) {
					await unsubscribe.call(this, stored.webhookId);
					delete data[slot];
				}
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const slot = slotOf(this.getMode());
		const stored = storedSubscription(this.getWorkflowStaticData('node'), slot);
		const request = this.getRequestObject() as unknown as { rawBody?: unknown };
		const check = verifySignature({
			rawBody: request.rawBody,
			header: headerValue(this.getHeaderData(), SIGNATURE_HEADER),
			secret: stored?.secret,
		});
		if (!check.valid) {
			this.getResponseObject().status(401).json({ error: 'invalid_signature', reason: check.reason });
			return { noWebhookResponse: true };
		}
		const event = jsonBody(Buffer.isBuffer(request.rawBody) ? request.rawBody.toString('utf8') : request.rawBody) as IDataObject;
		const expected = String(this.getNodeParameter('event'));
		if (acceptsEvent(event, expected)) {
			return { workflowData: [[{ json: flattenEvent(event) }]] };
		}
		if (slot === 'test' && IGNORED_EVENT_TYPES.includes(String(event?.type)) && useSampleEvent.call(this)) {
			const response = await lcrsRawRequest.call(this, 'GET', '/webhook-samples', { event: expected, per_page: 3 });
			if (response.statusCode >= 400) {
				throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
			}
			const page = jsonBody(response.body) as { data?: unknown[] };
			const items = (page.data ?? []).map((sample) => ({ json: flattenEvent(sample) }));
			return { workflowData: [items] };
		}
		// `webhook.test` ou autre type : accepté (2xx), sans lancer le workflow.
		return { webhookResponse: { received: true } };
	}
}
