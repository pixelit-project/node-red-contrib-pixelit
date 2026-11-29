'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');

async function main() {
    const directory = process.env.RUNNER_TEMP;
    const tag = process.env.NPM_DIST_TAG;
    if (!directory || !['latest', 'next'].includes(tag)) {
        throw new Error('Expected a runner temporary directory and npm dist-tag');
    }
    const [pack] = JSON.parse(execFileSync('npm', [
        'pack', '--json', '--pack-destination', directory
    ], { encoding: 'utf8' }));
    const response = await fetch(
        `https://registry.npmjs.org/${encodeURIComponent(pack.name)}/${encodeURIComponent(pack.version)}`,
        { signal: AbortSignal.timeout(15_000) }
    );
    if (response.status === 404) {
        execFileSync('npm', [
            'publish', path.join(directory, pack.filename), '--tag', tag, '--access', 'public'
        ], { stdio: 'inherit' });
        return;
    }
    if (!response.ok) throw new Error(`npm registry lookup failed with HTTP ${response.status}`);
    const published = await response.json();
    if (published.dist?.integrity !== pack.integrity) {
        throw new Error(`npm already contains a different package for ${pack.name}@${pack.version}`);
    }
    console.log(`${pack.name}@${pack.version} is already published with matching integrity.`);
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
