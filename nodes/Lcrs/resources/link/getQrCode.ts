// Opération « Get QR Code » de la ressource Link : action « Get QR Code » (015,
// contracts/connectors.md § Actions, research R11). Requête du routage : lecture du lien
// (`linkLookupPreSend`) ; `getQrCodePostReceive` lit ensuite `GET /links/{id}/qr-code` en binaire
// (taille envoyée en PNG seulement : l'API refuse `size` avec SVG) et dépose l'image par
// `prepareBinaryData` sous `qr-<slug>.<png|svg>`. Sortie JSON : `short_url`, `style` (en-tête
// `X-Qr-Style` : `standard` quand l'offre ne comprend pas le style à la marque).
import type {
	IDataObject,
	IExecuteSingleFunctions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { API_BASE, CREDENTIAL_NAME, INTEGRATION_HEADERS } from '../../constants';
import { apiError, headerValue } from '../../errors';
import { lookedUpLink } from '../../linkRef';
import { linkField } from './linkField';

const showOnlyForLinkGetQrCode = {
	operation: ['getQrCode'],
	resource: ['link'],
};

export const linkGetQrCodeDescription: INodeProperties[] = [
	linkField(showOnlyForLinkGetQrCode),
	{
		displayName: 'Format',
		name: 'format',
		type: 'options',
		default: 'png',
		description: 'Image format of the QR code',
		displayOptions: { show: showOnlyForLinkGetQrCode },
		options: [
			{ name: 'PNG', value: 'png' },
			{ name: 'SVG', value: 'svg' },
		],
	},
	{
		displayName: 'Size',
		name: 'size',
		type: 'options',
		default: 0,
		description:
			'Width of the PNG image in pixels: 256, 512, 1024 or 2048. Left on Automatic, 512 (or the smallest size that keeps the code readable).',
		displayOptions: { show: { ...showOnlyForLinkGetQrCode, format: ['png'] } },
		options: [
			{ name: 'Automatic', value: 0 },
			{ name: '256 Px', value: 256 },
			{ name: '512 Px', value: 512 },
			{ name: '1024 Px', value: 1024 },
			{ name: '2048 Px', value: 2048 },
		],
	},
	{
		displayName: 'Style',
		name: 'style',
		type: 'options',
		default: 'standard',
		description: 'Brand: colours and logo of the workspace (paid plans); standard otherwise',
		displayOptions: { show: showOnlyForLinkGetQrCode },
		options: [
			{ name: 'Standard', value: 'standard' },
			{ name: 'Brand', value: 'brand' },
		],
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		hint: 'The name of the output binary field to put the file in',
		displayOptions: { show: showOnlyForLinkGetQrCode },
	},
];

/** Paramètres de `GET /links/{id}/qr-code`. */
export function qrQuery(format: unknown, size: unknown, style: unknown): IDataObject {
	const chosen = format === 'svg' ? 'svg' : 'png';
	const query: IDataObject = { format: chosen, style: style === 'brand' ? 'brand' : 'standard' };
	if (chosen === 'png' && Number(size) > 0) {
		query.size = Number(size);
	}
	return query;
}

/** Après la lecture du lien : image du QR code en fichier binaire. */
export async function getQrCodePostReceive(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	const link = lookedUpLink.call(this, response);
	const query = qrQuery(this.getNodeParameter('format', 'png'), this.getNodeParameter('size', 0), this.getNodeParameter('style', 'standard'));
	const image = (await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL_NAME, {
		method: 'GET',
		baseURL: API_BASE,
		url: `/links/${encodeURIComponent(String(link.id))}/qr-code`,
		qs: query,
		headers: { ...INTEGRATION_HEADERS },
		encoding: 'arraybuffer',
		json: false,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as IN8nHttpFullResponse;
	const data = Buffer.from(image.body as ArrayBuffer);
	if (image.statusCode >= 400) {
		throw apiError(this.getNode(), image.statusCode, data.toString('utf8'), image.headers);
	}
	const extension = query.format as string;
	const fileName = `qr-${String(link.slug)}.${extension}`;
	const mimeType = extension === 'svg' ? 'image/svg+xml' : 'image/png';
	const binaryPropertyName = String(this.getNodeParameter('binaryPropertyName', 'data'));
	const binary = await this.helpers.prepareBinaryData(data, fileName, mimeType);
	return [
		{
			json: {
				short_url: link.short_url ?? null,
				style: headerValue(image.headers, 'X-Qr-Style') ?? query.style,
			},
			binary: { [binaryPropertyName]: binary },
		},
	];
}
