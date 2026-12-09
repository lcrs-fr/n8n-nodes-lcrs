// Credential « lcrs.fr API » (015, T027, research R3) : clé API du workspace collée par
// l'utilisateur, envoyée en `Authorization: Bearer`, testée sur `GET /api-keys/current`. n8n ne
// donne pas de libellé dynamique : l'aide suggère de nommer la credential d'après le workspace.
import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';
import { API_BASE, INTEGRATION_HEADERS } from '../nodes/Lcrs/constants';

/** Message du test de connexion sur un `401` : clé absente, invalide ou révoquée. */
export const INVALID_KEY_MESSAGE =
	'Invalid or revoked API key. Create a key in lcrs.fr → your workspace → Integrations, then update this credential.';

export class LcrsApi implements ICredentialType {
	name = 'lcrsApi';

	displayName = 'lcrs.fr API';

	icon: Icon = { light: 'file:../nodes/Lcrs/lcrs.svg', dark: 'file:../nodes/Lcrs/lcrs.svg' };

	documentationUrl = 'https://lcrs.fr/integrations/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Create a key in lcrs.fr → your workspace → Integrations: https://lcrs.fr/. Tip: name this credential after the workspace.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: API_BASE,
			url: '/api-keys/current',
			method: 'GET',
			headers: { Accept: 'application/json', ...INTEGRATION_HEADERS },
		},
		// Clé refusée (SC-005) : explication et étape suivante plutôt que « Unauthorized ».
		rules: [
			{
				type: 'responseCode',
				properties: { value: 401, message: INVALID_KEY_MESSAGE },
			},
		],
	};
}
