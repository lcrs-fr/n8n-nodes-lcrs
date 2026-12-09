// Ressource « Link » : opérations et champs (015, contracts/connectors.md). Create (avec l'option
// « Return Existing Link if Found »), Get Many (recherche « Find Link »), Update, Delete, Get Stats
// et Get QR Code (T060). Opérations rangées par ordre alphabétique (lint de n8n).
import type { INodeProperties } from 'n8n-workflow';
import { linkLookupPreSend } from '../../linkRef';
import { createLinkPostReceive, createLinkPreSend, linkCreateDescription } from './create';
import { deleteLinkPostReceive, deleteLinkPreSend, linkDeleteDescription } from './delete';
import { getAllLinksPostReceive, getAllLinksPreSend, linkGetAllDescription } from './getAll';
import { getQrCodePostReceive, linkGetQrCodeDescription } from './getQrCode';
import { getStatsPostReceive, linkGetStatsDescription } from './getStats';
import { linkUpdateDescription, updateLinkPostReceive, updateLinkPreSend } from './update';

const showOnlyForLinks = {
	resource: ['link'],
};

export const linkDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showOnlyForLinks },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a short link',
				description: 'Create a short link, with its tags, UTM parameters and domain',
				routing: {
					request: {
						method: 'POST',
						url: '/links',
						// Les réponses d'erreur passent par createLinkPostReceive, qui montre le message de l'API.
						ignoreHttpStatusErrors: true,
					},
					send: { preSend: [createLinkPreSend] },
					output: { postReceive: [createLinkPostReceive] },
				},
			},
			{
				name: 'Delete',
				value: 'delete',
				action: 'Delete a link',
				description: 'Delete a short link by its ID, short URL or slug',
				routing: {
					request: { method: 'DELETE', url: '/links', ignoreHttpStatusErrors: true },
					send: { preSend: [deleteLinkPreSend] },
					output: { postReceive: [deleteLinkPostReceive] },
				},
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many links',
				description: 'Find links by short URL, slug or destination, most recent first',
				routing: {
					request: { method: 'GET', url: '/links', ignoreHttpStatusErrors: true },
					send: { preSend: [getAllLinksPreSend] },
					output: { postReceive: [getAllLinksPostReceive] },
				},
			},
			{
				name: 'Get QR Code',
				value: 'getQrCode',
				action: 'Get the QR code of a link',
				description: 'Return the QR code image of a short link (PNG or SVG)',
				routing: {
					request: { method: 'GET', url: '/links', ignoreHttpStatusErrors: true },
					send: { preSend: [linkLookupPreSend] },
					output: { postReceive: [getQrCodePostReceive] },
				},
			},
			{
				name: 'Get Stats',
				value: 'getStats',
				action: 'Get the stats of a link',
				description: 'Return the clicks of a link over a period',
				routing: {
					request: { method: 'GET', url: '/links', ignoreHttpStatusErrors: true },
					send: { preSend: [linkLookupPreSend] },
					output: { postReceive: [getStatsPostReceive] },
				},
			},
			{
				name: 'Update',
				value: 'update',
				action: 'Update a link',
				description: 'Update the destination, title, tags, UTM parameters or expiry of a link',
				routing: {
					request: { method: 'PATCH', url: '/links', ignoreHttpStatusErrors: true },
					send: { preSend: [updateLinkPreSend] },
					output: { postReceive: [updateLinkPostReceive] },
				},
			},
		],
		default: 'create',
	},
	...linkCreateDescription,
	...linkGetAllDescription,
	...linkUpdateDescription,
	...linkDeleteDescription,
	...linkGetStatsDescription,
	...linkGetQrCodeDescription,
];
