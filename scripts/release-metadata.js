'use strict';

const fs = require('node:fs');

function releaseVersion(tag) {
    const match = /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(beta|rc)\.(?:0|[1-9]\d*))?)$/.exec(tag);
    if (!match) throw new Error(`Unsupported release tag: ${tag}`);
    return { version: match[1], prerelease: Boolean(match[2]), npmTag: match[2] ? 'next' : 'latest' };
}

function changelogSection(readme, title) {
    const changelog = readme.indexOf('## Changelog\n');
    if (changelog < 0) throw new Error('Missing README changelog');
    const headings = [...readme.slice(changelog).matchAll(/^#{2,3} (.+)\n/gm)];
    const matches = headings.filter(heading => heading[1] === title || heading[1].split(' (')[0] === title);
    if (matches.length > 1) throw new Error(`Duplicate changelog section: ${title}`);
    if (!matches.length) return null;
    const [heading] = matches;
    const start = changelog + heading.index;
    const next = headings[headings.indexOf(heading) + 1];
    const end = next ? changelog + next.index : readme.length;
    return { start, end, body: readme.slice(start + heading[0].length, end).trim() };
}

function notes(readme, title) {
    const section = changelogSection(readme, title);
    if (!section?.body) throw new Error(`Missing or empty changelog section: ${title}`);
    return section.body + '\n';
}

function prepare(readme, release, date) {
    if (release.prerelease) {
        notes(readme, 'Unreleased');
        return readme;
    }
    if (changelogSection(readme, release.version)) {
        notes(readme, release.version);
        return readme;
    }
    const unreleased = changelogSection(readme, 'Unreleased');
    const body = notes(readme, 'Unreleased');
    return readme.slice(0, unreleased.start) +
        `### Unreleased\n\n### ${release.version} (${date})\n\n${body}\n` +
        readme.slice(unreleased.end);
}

function main() {
    const [command, tag, output] = process.argv.slice(2);
    const release = releaseVersion(tag);
    const manifest = JSON.parse(fs.readFileSync('package.json'));
    const lock = JSON.parse(fs.readFileSync('package-lock.json'));
    const readme = fs.readFileSync('README.md', 'utf8');
    if (!lock.packages?.[''] || lock.name !== manifest.name || lock.packages[''].name !== manifest.name) {
        throw new Error('package-lock.json must describe the root package');
    }

    if (command === 'prepare') {
        const updated = prepare(readme, release, new Date().toISOString().slice(0, 10));
        manifest.version = lock.version = lock.packages[''].version = release.version;
        fs.writeFileSync('package.json', JSON.stringify(manifest, null, 4) + '\n');
        fs.writeFileSync('package-lock.json', JSON.stringify(lock, null, 4) + '\n');
        fs.writeFileSync('README.md', updated);
    } else if (command === 'verify' && output) {
        if ([manifest.version, lock.version, lock.packages[''].version].some(version => version !== release.version)) {
            throw new Error('Package and lockfile must match the prepared release tag');
        }
        fs.writeFileSync(output, notes(readme, release.prerelease ? 'Unreleased' : release.version));
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `prerelease=${release.prerelease}\nnpm_tag=${release.npmTag}\n`);
    } else {
        throw new Error('Use prepare TAG or verify TAG NOTES_FILE');
    }
}

if (require.main === module) main();
module.exports = { releaseVersion, notes, prepare };
