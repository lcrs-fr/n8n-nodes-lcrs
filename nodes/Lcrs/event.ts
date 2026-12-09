// Déclencheurs et sorties des envois (015, R12, contracts/connectors.md § Déclencheurs), reprise
// TypeScript de `shared/operations.json` (triggers, outputs) et de `shared/flatten-event.mjs` ; les
// tests vérifient l'accord avec ces fichiers et les sorties de `shared/fixtures/events/`.
import type { IDataObject } from 'n8n-workflow';
import { routingRuleList } from './flatten';

type OutputGroup = 'event' | 'link' | 'click_threshold' | 'moderation' | 'expiry' | 'destination';

export interface TriggerDefinition {
	event: string;
	name: string;
	description: string;
	outputs: OutputGroup[];
}

/** Les neuf déclencheurs, dans l'ordre de `operations.json`. */
export const TRIGGERS: readonly TriggerDefinition[] = [
	{ event: 'link.created', name: 'New Link', description: 'Triggers when a short link is created.', outputs: ['event', 'link'] },
	{ event: 'link.updated', name: 'Updated Link', description: 'Triggers when a short link is updated.', outputs: ['event', 'link'] },
	{ event: 'link.deleted', name: 'Deleted Link', description: 'Triggers when a short link is deleted.', outputs: ['event', 'link'] },
	{ event: 'link.expired', name: 'Expired Link', description: 'Triggers when a short link expires.', outputs: ['event', 'link', 'expiry'] },
	{
		event: 'link.moderated',
		name: 'Link Moderated',
		description: 'Triggers when lcrs.fr blocks a link or puts it under review.',
		outputs: ['event', 'link', 'moderation'],
	},
	{ event: 'link.restored', name: 'Link Restored', description: 'Triggers when a moderated link is restored.', outputs: ['event', 'link'] },
	{
		event: 'destination.down',
		name: 'Destination Down',
		description: 'Triggers when the destination of a monitored link stops responding.',
		outputs: ['event', 'link', 'destination'],
	},
	{
		event: 'destination.up',
		name: 'Destination Back Up',
		description: 'Triggers when the destination of a monitored link responds again.',
		outputs: ['event', 'link', 'destination'],
	},
	{
		event: 'link.click_threshold',
		name: 'Click Threshold Reached',
		description: 'Triggers when a link reaches the chosen number of clicks.',
		outputs: ['event', 'link', 'click_threshold'],
	},
];

/** Sorties de chaque groupe : clé et chemin dans le corps de l'envoi. */
export const OUTPUTS: Readonly<Record<OutputGroup, ReadonlyArray<[string, string]>>> = {
	event: [
		['id', 'id'],
		['event_type', 'type'],
		['occurred_at', 'created_at'],
		['workspace_id', 'workspace'],
	],
	link: [
		['link_id', 'data.link.id'],
		['short_url', 'data.link.short_url'],
		['slug', 'data.link.slug'],
		['domain', 'data.link.domain.name'],
		['destination_url', 'data.link.destination_url'],
		['title', 'data.link.title'],
		['status', 'data.link.status'],
		['click_count', 'data.link.click_count'],
		['created_at', 'data.link.created_at'],
		['updated_at', 'data.link.updated_at'],
		['expires_at', 'data.link.expires_at'],
		['tags_text', 'data.link.tags'],
		['tags', 'data.link.tags'],
		['routing_rules_count', 'data.link.routing_rules'],
		['routing_rules', 'data.link.routing_rules'],
	],
	click_threshold: [
		['threshold', 'data.threshold'],
		['threshold_click_count', 'data.click_count'],
	],
	moderation: [
		['moderation_state', 'data.state'],
		['moderation_reason', 'data.public_reason'],
	],
	expiry: [['expired_deleted', 'data.deleted']],
	destination: [
		['destination_state', 'data.destination_status.state'],
		['destination_unstable', 'data.destination_status.unstable'],
		['destination_reason', 'data.destination_status.reason'],
		['destination_http_status', 'data.destination_status.http_status'],
		['destination_checked_at', 'data.destination_status.checked_at'],
		['alert_destination_url', 'data.destination_url'],
	],
};

/** Envoi de test de la 012 : accepté, jamais transmis au workflow. */
export const IGNORED_EVENT_TYPES: readonly string[] = ['webhook.test'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

function at(source: unknown, dotted: string): unknown {
	let value: unknown = source;
	for (const part of dotted.split('.')) {
		if (!isRecord(value)) {
			return undefined;
		}
		value = value[part];
	}
	return value;
}

export function tagList(tags: unknown): Array<{ key: string; value: string }> {
	return isRecord(tags)
		? Object.entries(tags).map(([key, value]) => ({ key, value: value === null || value === undefined ? '' : String(value) }))
		: [];
}

export function triggerOf(event: string): TriggerDefinition | undefined {
	return TRIGGERS.find((trigger) => trigger.event === event);
}

/** Vrai si l'envoi doit lancer le déclencheur de l'événement `expected`. */
export function acceptsEvent(event: unknown, expected: string): boolean {
	return isRecord(event) && typeof event.type === 'string' && !IGNORED_EVENT_TYPES.includes(event.type) && event.type === expected;
}

/** Sorties à plat d'un envoi ou d'un exemple (`sample` pour un exemple seulement). */
export function flattenEvent(event: unknown): IDataObject {
	if (!isRecord(event) || typeof event.type !== 'string') {
		throw new TypeError('Envoi illisible : objet JSON avec un type attendu.');
	}
	const trigger = triggerOf(event.type);
	if (trigger === undefined) {
		throw new TypeError(`Type d'événement sans déclencheur : « ${event.type} ».`);
	}
	const out: IDataObject = {};
	for (const group of trigger.outputs) {
		for (const [key, source] of OUTPUTS[group]) {
			const value = at(event, source);
			if (key === 'tags_text') {
				out.tags_text = tagList(value)
					.map((tag) => `${tag.key}=${tag.value}`)
					.join('; ');
			} else if (key === 'tags') {
				out.tags = tagList(value);
			} else if (key === 'routing_rules_count') {
				out.routing_rules_count = routingRuleList(value).length;
			} else if (key === 'routing_rules') {
				out.routing_rules = JSON.stringify(routingRuleList(value));
			} else {
				out[key] = value === undefined ? null : (value as IDataObject[string]);
			}
		}
	}
	if (typeof event.sample === 'string') {
		out.sample = event.sample;
	}
	return out;
}
