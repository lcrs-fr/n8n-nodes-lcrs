// Erreurs de l'API traduites en erreurs n8n (015, research R15, `shared/errors.json`).
//
// Le message montré est toujours `error.message` de l'API (en français), la description donne le
// code, les détails utiles (champ, limite, adresse de gestion, date de reprise) et la conduite à
// tenir. n8n ne retente pas de lui-même : « Retry On Fail » est conseillé pour le débit et les
// erreurs temporaires, jamais pour `quota_exceeded` ni `creation_limit_reached`.
import { NodeApiError, type INode, type JsonObject } from 'n8n-workflow';

export type ErrorKind = 'auth' | 'rate_limit' | 'temporary' | 'not_found' | 'user';

/**
 * Nature des codes qui ne sont pas des erreurs ordinaires (`user`), reprise de `shared/errors.json`
 * (les tests vérifient l'accord code par code).
 */
export const ERROR_KINDS: Readonly<Record<string, ErrorKind>> = {
	unauthenticated: 'auth',
	not_found: 'not_found',
	idempotency_in_progress: 'temporary',
	delivery_in_progress: 'temporary',
	rate_limited: 'rate_limit',
	internal_error: 'temporary',
	service_unavailable: 'temporary',
};

export const AUTH_HINT =
	'Update the lcrs.fr credential with a new API key (lcrs.fr → your workspace → Integrations).';
export const RATE_LIMIT_HINT =
	'Too many requests: enable "Retry On Fail" in the node settings to retry after the delay.';
export const TEMPORARY_HINT =
	'Temporary error: enable "Retry On Fail" in the node settings to retry.';

export interface ApiErrorInfo {
	status: number;
	code?: string;
	kind: ErrorKind;
	message: string;
	description?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Nature d'une erreur selon son code, à défaut selon son statut HTTP. */
export function kindOf(code: string | undefined, status: number): ErrorKind {
	if (code !== undefined && ERROR_KINDS[code] !== undefined) {
		return ERROR_KINDS[code];
	}
	if (status === 401) {
		return 'auth';
	}
	return status >= 500 ? 'temporary' : 'user';
}

/** Valeur d'un en-tête de réponse, quelle que soit sa casse. */
export function headerValue(headers: unknown, name: string): string | undefined {
	if (!isRecord(headers)) {
		return undefined;
	}
	const wanted = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === wanted && value !== undefined && value !== null) {
			return Array.isArray(value) ? String(value[0]) : String(value);
		}
	}
	return undefined;
}

/** Corps JSON d'une réponse, qu'il arrive décodé ou en texte. */
export function jsonBody(body: unknown): unknown {
	if (typeof body !== 'string') {
		return body;
	}
	try {
		return JSON.parse(body);
	} catch {
		return body;
	}
}

function detailLines(details: unknown, message = ''): string[] {
	if (Array.isArray(details)) {
		return details
			.filter(isRecord)
			.map((detail) =>
				detail.field !== undefined ? `${String(detail.field)}: ${String(detail.message ?? detail.code ?? '')}` : String(detail.message ?? ''),
			)
			.filter((line) => line.trim() !== '');
	}
	if (!isRecord(details)) {
		return [];
	}
	const lines: string[] = [];
	const labels: Array<[string, string]> = [
		['suggestion', 'Suggestion'],
		['manage_url', 'Manage'],
		['retry_at', 'Possible again from'],
		['resets_at', 'Limit resets at'],
		['upgrade_plan', 'Plan with a higher limit'],
	];
	for (const [key, label] of labels) {
		// L'adresse de gestion figure déjà dans le message d'un appel d'outil (refus `max_webhooks`).
		if (key === 'manage_url' && message.includes(String(details[key]))) {
			continue;
		}
		if (details[key] !== undefined && details[key] !== null) {
			lines.push(`${label}: ${String(details[key])}`);
		}
	}
	return lines;
}

/** Message et description d'une réponse d'erreur de l'API. */
export function describeApiError(status: number, rawBody: unknown, headers?: unknown): ApiErrorInfo {
	const body = jsonBody(rawBody);
	const error = isRecord(body) && isRecord(body.error) ? body.error : undefined;
	const code = typeof error?.code === 'string' ? error.code : undefined;
	const kind = kindOf(code, status);
	const message =
		typeof error?.message === 'string' && error.message.trim() !== ''
			? error.message
			: `lcrs.fr API error (HTTP ${status})`;
	const lines: string[] = [];
	if (code !== undefined) {
		lines.push(`Error code: ${code}`);
	}
	lines.push(...detailLines(error?.details, message));
	if (kind === 'auth') {
		lines.push(AUTH_HINT);
	} else if (kind === 'rate_limit') {
		const retryAfter = headerValue(headers, 'Retry-After');
		lines.push(retryAfter !== undefined ? `${RATE_LIMIT_HINT} Retry-After: ${retryAfter} s.` : RATE_LIMIT_HINT);
	} else if (kind === 'temporary') {
		lines.push(TEMPORARY_HINT);
	}
	return { status, code, kind, message, description: lines.length > 0 ? lines.join('\n') : undefined };
}

/** Erreur n8n (`NodeApiError`) portant le message de l'API. */
export function apiError(node: INode, status: number, rawBody: unknown, headers?: unknown): NodeApiError {
	const info = describeApiError(status, rawBody, headers);
	const body = jsonBody(rawBody);
	const response: JsonObject = isRecord(body) ? (body as JsonObject) : { body: String(body ?? '') };
	return new NodeApiError(node, response, {
		message: info.message,
		description: info.description,
		httpCode: String(status),
	});
}

/** Codes du détail `url` d'un `422` qui refusent l'adresse d'abonnement (`EndpointGuard`, 012). */
export const SUBSCRIBE_URL_CODES: readonly string[] = ['url_not_https', 'url_not_public'];

/** Phrase ajoutée au refus de l'adresse d'un déclencheur (`shared/errors.json` : subscribe_url_refused). */
export const SUBSCRIBE_URL_HINT =
	'A self-hosted instance must be reachable from the Internet over https for triggers; actions work without it.';

/** Vrai si la réponse refuse l'adresse de réception du déclencheur. */
export function isSubscribeUrlRefusal(status: number, rawBody: unknown): boolean {
	const body = jsonBody(rawBody);
	const error = isRecord(body) && isRecord(body.error) ? body.error : undefined;
	return (
		status === 422 &&
		Array.isArray(error?.details) &&
		error.details.some(
			(detail) => isRecord(detail) && detail.field === 'url' && SUBSCRIBE_URL_CODES.includes(String(detail.code)),
		)
	);
}

/**
 * Refus de l'abonnement d'un déclencheur (`POST /webhooks`) : erreur de l'API, plus l'explication
 * de l'instance auto-hébergée quand l'adresse de n8n est refusée (pas en https, pas publique).
 */
export function subscribeError(node: INode, status: number, rawBody: unknown, headers?: unknown): NodeApiError {
	if (!isSubscribeUrlRefusal(status, rawBody)) {
		return apiError(node, status, rawBody, headers);
	}
	const info = describeApiError(status, rawBody, headers);
	const body = jsonBody(rawBody);
	return new NodeApiError(node, isRecord(body) ? (body as JsonObject) : { body: String(body ?? '') }, {
		message: `${info.message} ${SUBSCRIBE_URL_HINT}`,
		description: info.description,
		httpCode: String(status),
	});
}
