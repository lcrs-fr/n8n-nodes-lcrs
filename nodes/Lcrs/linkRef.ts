// Champ « Link » des opérations sur un lien existant (015, contracts/connectors.md § Actions,
// règles communes, cas partagés `shared/link-ref-cases.json`) : identifiant `lnk_…`, lien court
// (avec ou sans `https://`, l'API le lit comme `https://…`) ou slug.
//
// - Identifiant : utilisé tel quel.
// - Lien court ou slug : `GET /links?short_url=…` ou `?slug=…`, une page d'un lien ; `meta.total`
//   dit le nombre de correspondances. Aucune : « lien introuvable ». Un slug présent sur plusieurs
//   domaines du workspace : erreur qui demande le lien court ou l'identifiant, jamais le plus récent.
import {
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type IN8nHttpFullResponse,
} from 'n8n-workflow';
import { text } from './dedupeKey';
import { apiError, jsonBody } from './errors';
import { lcrsRawRequest } from './transport';

/** Messages de `shared/operations.json` (rules.link_ref), en anglais (les tests les comparent). */
export const LINK_REF_MESSAGES = {
	invalid: 'Link: give the link ID (lnk_…), its short URL or its slug.',
	notFound: 'Link not found: no link of this workspace matches {ref}.',
	ambiguous: 'The slug {ref} is used on {count} domains of this workspace: give the short URL or the link ID instead.',
} as const;

export type LinkRef = { kind: 'id' | 'short_url' | 'slug'; value: string } | { kind: 'invalid' };

const ID = /^lnk_[1-9A-HJ-NP-Za-km-z]+$/;
const SLUG = /^[A-Za-z0-9_-]{3,64}$/;

/** Forme du champ « Link ». */
export function parseLinkRef(ref: unknown): LinkRef {
	const value = text(ref);
	if (value === undefined) {
		return { kind: 'invalid' };
	}
	if (ID.test(value)) {
		return { kind: 'id', value };
	}
	if (SLUG.test(value)) {
		return { kind: 'slug', value };
	}
	if (/[./]/.test(value) && !/\s/.test(value)) {
		return { kind: 'short_url', value };
	}
	return { kind: 'invalid' };
}

/** Message avec `{ref}` et `{count}` remplacés. */
export function linkRefMessage(key: keyof typeof LINK_REF_MESSAGES, values: Record<string, string | number> = {}): string {
	return LINK_REF_MESSAGES[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
}

/** Première page d'une recherche de liens et nombre de correspondances. */
export async function searchLinks(
	this: IExecuteSingleFunctions,
	query: IDataObject,
): Promise<{ link: IDataObject | undefined; total: number }> {
	const response = await lcrsRawRequest.call(this, 'GET', '/links', { ...query, per_page: 1 });
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	const body = (jsonBody(response.body) ?? {}) as IDataObject;
	const data = Array.isArray(body.data) ? (body.data as IDataObject[]) : [];
	const meta = (body.meta ?? {}) as IDataObject;
	return { link: data[0], total: typeof meta.total === 'number' ? meta.total : data.length };
}

/** Forme du paramètre `link` ; forme illisible : erreur avant tout appel. */
export function linkRefParameter(this: IExecuteSingleFunctions): Exclude<LinkRef, { kind: 'invalid' }> {
	const ref = parseLinkRef(this.getNodeParameter('link', ''));
	if (ref.kind === 'invalid') {
		throw new NodeOperationError(this.getNode(), LINK_REF_MESSAGES.invalid, { itemIndex: this.getItemIndex() });
	}
	return ref;
}

/** Lien unique d'une page de recherche (`meta.total`) : introuvable ou slug ambigu = erreur. */
export function uniqueLink(this: IExecuteSingleFunctions, ref: string, link: IDataObject | undefined, total: number): IDataObject {
	const itemIndex = this.getItemIndex();
	if (total === 0 || link === undefined) {
		throw new NodeOperationError(this.getNode(), linkRefMessage('notFound', { ref }), { itemIndex });
	}
	if (total > 1) {
		throw new NodeOperationError(this.getNode(), linkRefMessage('ambiguous', { ref, count: total }), { itemIndex });
	}
	return link;
}

/** Identifiant du lien désigné par le paramètre `link` (recherche pour un lien court ou un slug). */
export async function resolveLinkId(this: IExecuteSingleFunctions): Promise<string> {
	const ref = linkRefParameter.call(this);
	if (ref.kind === 'id') {
		return ref.value;
	}
	const { link, total } = await searchLinks.call(this, { [ref.kind]: ref.value });
	return String(uniqueLink.call(this, ref.value, link, total).id);
}

/**
 * Avant l'envoi d'une opération qui lit le lien (Get Stats, Get QR Code) : `GET /links/{id}` pour
 * un identifiant, recherche `GET /links?…&per_page=1` pour un lien court ou un slug.
 */
export async function linkLookupPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const ref = linkRefParameter.call(this);
	requestOptions.method = 'GET';
	if (ref.kind === 'id') {
		requestOptions.url = `/links/${encodeURIComponent(ref.value)}`;
	} else {
		requestOptions.url = '/links';
		requestOptions.qs = { ...(requestOptions.qs ?? {}), [ref.kind]: ref.value, per_page: 1 };
	}
	return requestOptions;
}

/** Lien lu par `linkLookupPreSend` : erreur de l'API, lien introuvable ou slug ambigu levés. */
export function lookedUpLink(this: IExecuteSingleFunctions, response: IN8nHttpFullResponse): IDataObject {
	if (response.statusCode >= 400) {
		throw apiError(this.getNode(), response.statusCode, response.body, response.headers);
	}
	const ref = linkRefParameter.call(this);
	const body = (jsonBody(response.body) ?? {}) as IDataObject;
	if (ref.kind === 'id') {
		return body;
	}
	const data = Array.isArray(body.data) ? (body.data as IDataObject[]) : [];
	const total = Number(((body.meta ?? {}) as IDataObject).total ?? data.length);
	return uniqueLink.call(this, ref.value, data[0], total);
}
