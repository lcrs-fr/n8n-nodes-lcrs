// Opération « Get Stats » de la ressource Link : action « Get Link Stats » (015,
// contracts/connectors.md § Actions, research R10). Requête du routage : lecture du lien
// (`linkLookupPreSend`) ; `getStatsPostReceive` lit ensuite `/analytics` (`linkStats`).
// Sortie : `total_clicks`, `click_count_all_time`, `by_day[]`, `top_countries[]`,
// `top_referrers[]`, `top_devices[]`, `plan_notice` (Free : résultat partiel).
import {
	NodeOperationError,
	type IExecuteSingleFunctions,
	type IN8nHttpFullResponse,
	type INodeExecutionData,
	type INodeProperties,
} from 'n8n-workflow';
import { lookedUpLink } from '../../linkRef';
import { CUSTOM_PERIOD_MESSAGE, linkStats, periodQuery } from '../../stats';
import { linkField } from './linkField';

const showOnlyForLinkGetStats = {
	operation: ['getStats'],
	resource: ['link'],
};

export const linkGetStatsDescription: INodeProperties[] = [
	linkField(showOnlyForLinkGetStats),
	{
		displayName: 'Period',
		name: 'period',
		type: 'options',
		default: 'last_30_days',
		description: 'Period of the statistics (Paris time)',
		displayOptions: { show: showOnlyForLinkGetStats },
		options: [
			{ name: 'Last 7 Days', value: 'last_7_days' },
			{ name: 'Last 30 Days', value: 'last_30_days' },
			{ name: 'Previous Month', value: 'previous_month' },
			{ name: 'Custom', value: 'custom' },
		],
	},
	{
		displayName: 'From',
		name: 'from',
		type: 'dateTime',
		default: '',
		description: 'First day of a custom period (YYYY-MM-DD)',
		displayOptions: { show: { ...showOnlyForLinkGetStats, period: ['custom'] } },
	},
	{
		displayName: 'To',
		name: 'to',
		type: 'dateTime',
		default: '',
		description: 'Last day of a custom period (YYYY-MM-DD)',
		displayOptions: { show: { ...showOnlyForLinkGetStats, period: ['custom'] } },
	},
];

/** Après la lecture du lien : statistiques de la période. */
export async function getStatsPostReceive(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	const period = periodQuery(
		this.getNodeParameter('period', 'last_30_days'),
		this.getNodeParameter('from', ''),
		this.getNodeParameter('to', ''),
	);
	if (period === null) {
		throw new NodeOperationError(this.getNode(), CUSTOM_PERIOD_MESSAGE, { itemIndex: this.getItemIndex() });
	}
	const link = lookedUpLink.call(this, response);
	return [{ json: await linkStats.call(this, link, period) }];
}
