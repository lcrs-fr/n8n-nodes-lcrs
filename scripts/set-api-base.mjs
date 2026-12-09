// Adresse de l'API fixée à la construction (015, research R23), après `n8n-node build` :
// sans `LCRS_API_BASE`, le paquet garde https://lcrs.fr/api/v1 ; avec, cette adresse remplace
// celle des paquets publiés dans les fichiers JavaScript de `dist/` (recette locale :
// `LCRS_API_BASE=http://host.docker.internal:8000/api/v1 sh integrations/run-tests.sh --build`).
// Le nœud ne lit jamais l'environnement à l'exécution, ce que n8n interdit aux nœuds vérifiés.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_API_BASE = 'https://lcrs.fr/api/v1';

/** Adresse contrôlée : http(s), chemin finissant par /api/v1, sans barre finale. */
export function checkApiBase(value) {
	let url;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`LCRS_API_BASE invalide : « ${value} » (adresse http(s) attendue).`);
	}
	if (!['http:', 'https:'].includes(url.protocol) || !/\/api\/v1$/.test(url.pathname) || url.search !== '' || url.hash !== '') {
		throw new Error(`LCRS_API_BASE invalide : « ${value} » (forme attendue : http(s)://hôte[:port]/api/v1).`);
	}
	return `${url.origin}${url.pathname}`;
}

function* javascriptFiles(dir) {
	for (const name of readdirSync(dir)) {
		const file = path.join(dir, name);
		if (statSync(file).isDirectory()) {
			yield* javascriptFiles(file);
		} else if (file.endsWith('.js')) {
			yield file;
		}
	}
}

/** Remplace l'adresse par défaut dans les fichiers JavaScript de `dist` ; rend les fichiers changés. */
export function setApiBase(distDir, apiBase) {
	const target = checkApiBase(apiBase);
	const changed = [];
	if (target === DEFAULT_API_BASE) {
		return changed;
	}
	for (const file of javascriptFiles(distDir)) {
		const content = readFileSync(file, 'utf8');
		if (content.includes(DEFAULT_API_BASE)) {
			writeFileSync(file, content.split(DEFAULT_API_BASE).join(target));
			changed.push(file);
		}
	}
	if (changed.length === 0) {
		throw new Error(`Adresse ${DEFAULT_API_BASE} introuvable dans ${distDir} : construction incomplète ?`);
	}
	return changed;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const apiBase = process.env.LCRS_API_BASE || DEFAULT_API_BASE;
	const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
	const changed = setApiBase(dist, apiBase);
	console.log(changed.length === 0 ? `API : ${DEFAULT_API_BASE}` : `API : ${checkApiBase(apiBase)} (${changed.length} fichier(s) de dist/)`);
}
