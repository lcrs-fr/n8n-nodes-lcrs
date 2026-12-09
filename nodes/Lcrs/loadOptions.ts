// Liste dynamique des domaines (champ « Domain ») : `GET /domains`, filtrée sur les domaines actifs
// (contracts/connectors.md, `shared/operations.json` : fields.domain.source).
import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';
import { lcrsApiRequest } from './transport';

const PER_PAGE = 100;
/** Garde-fou : 50 pages de 100 domaines. */
const MAX_PAGES = 50;

interface DomainPage {
	data?: Array<{ id?: string; name?: string; status?: string; is_workspace_default?: boolean }>;
	meta?: { total?: number };
}

export async function getDomains(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const options: INodePropertyOptions[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const body = (await lcrsApiRequest.call(this, 'GET', '/domains', {
			page,
			per_page: PER_PAGE,
		})) as DomainPage;
		const data = body.data ?? [];
		for (const domain of data) {
			if (domain.status === 'active' && domain.id !== undefined && domain.name !== undefined) {
				options.push({
					name: domain.name,
					value: domain.id,
					description: domain.is_workspace_default ? 'Default domain of the workspace' : undefined,
				});
			}
		}
		if (data.length < PER_PAGE || page * PER_PAGE >= (body.meta?.total ?? 0)) {
			break;
		}
	}
	return options;
}
