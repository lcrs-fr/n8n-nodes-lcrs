// Champ « Link » des opérations sur un lien existant (Update, Delete, Get Stats, Get QR Code).
import type { INodeProperties } from 'n8n-workflow';

export const linkField = (show: Record<string, string[]>): INodeProperties => ({
	displayName: 'Link',
	name: 'link',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'lnk_1CfhK2qKFyECr9Rx5oPk7i',
	description:
		'Link ID (lnk_…), short URL or slug. A slug used on several domains is refused: give the short URL or the ID.',
	displayOptions: { show },
});
