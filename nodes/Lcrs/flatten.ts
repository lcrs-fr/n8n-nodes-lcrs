// Sorties à plat d'un lien (015, contracts/connectors.md, `shared/operations.json` : outputs.link),
// les mêmes que celles des déclencheurs ; règles de routage (017) en nombre et en texte JSON.
import type { IDataObject } from 'n8n-workflow';

export interface FlatLink extends IDataObject {
	link_id: string | null;
	short_url: string | null;
	slug: string | null;
	domain: string | null;
	destination_url: string | null;
	title: string | null;
	status: string | null;
	click_count: number | null;
	created_at: string | null;
	updated_at: string | null;
	expires_at: string | null;
	tags_text: string;
	tags: Array<{ key: string; value: string }>;
	routing_rules_count: number;
	routing_rules: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | null => (value === undefined || value === null ? null : String(value));

/** Règles de routage du lien (017), liste vide si le champ est absent (événement figé avant l'API 1.12.0). */
export function routingRuleList(rules: unknown): unknown[] {
	return Array.isArray(rules) ? rules : [];
}

/** Représentation `Link` de l'API ramenée aux sorties du connecteur. */
export function flattenLink(link: unknown): FlatLink {
	const source = isRecord(link) ? link : {};
	const domain = isRecord(source.domain) ? source.domain.name : source.domain;
	const tagEntries = isRecord(source.tags) ? Object.entries(source.tags) : [];
	const tags = tagEntries.map(([key, value]) => ({ key, value: String(value) }));
	const rules = routingRuleList(source.routing_rules);
	return {
		link_id: str(source.id),
		short_url: str(source.short_url),
		slug: str(source.slug),
		domain: str(domain),
		destination_url: str(source.destination_url),
		title: str(source.title),
		status: str(source.status),
		click_count: typeof source.click_count === 'number' ? source.click_count : null,
		created_at: str(source.created_at),
		updated_at: str(source.updated_at),
		expires_at: str(source.expires_at),
		tags_text: tags.map(({ key, value }) => `${key}=${value}`).join('; '),
		tags,
		routing_rules_count: rules.length,
		routing_rules: JSON.stringify(rules),
	};
}
