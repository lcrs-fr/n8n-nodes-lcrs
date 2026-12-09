// Nœud n8n de lcrs.fr (015, T027, T060) : style déclaratif, ressource Link. Chaque requête porte
// `Lcrs-Integration: n8n/<version>` et `User-Agent: lcrs-n8n/<version>` (R2), l'adresse de l'API
// étant fixée à la construction (R23).
import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import { API_BASE, CREDENTIAL_NAME, INTEGRATION_HEADERS } from './constants';
import { getDomains } from './loadOptions';
import { linkDescription } from './resources/link';

export class Lcrs implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'lcrs.fr',
		name: 'lcrs',
		icon: { light: 'file:lcrs.svg', dark: 'file:lcrs.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Create, find and manage short links with lcrs.fr, the French link shortener',
		defaults: {
			name: 'lcrs.fr',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: CREDENTIAL_NAME,
				required: true,
			},
		],
		requestDefaults: {
			baseURL: API_BASE,
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
				...INTEGRATION_HEADERS,
			},
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Link',
						value: 'link',
					},
				],
				default: 'link',
			},
			...linkDescription,
		],
	};

	methods = {
		loadOptions: {
			getDomains,
		},
	};
}
