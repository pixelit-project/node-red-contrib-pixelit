'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { releaseVersion, prepare, notes } = require('../scripts/release-metadata');

const readme = '## Changelog\n\n### Unreleased\n\n- New feature.\n- Another change.\n\n### 0.6.0 (2026-11-13)\n\n- Previous release.\n';

test('stable tags finalize the README changelog and prereleases keep Unreleased', () => {
    const stable = releaseVersion('v0.7.0');
    assert.deepEqual(stable, { version: '0.7.0', prerelease: false, npmTag: 'latest' });
    const updated = prepare(readme, stable, '2026-11-29');
    assert.match(updated, /### Unreleased\n\n### 0\.7\.0 \(2026-11-29\)/);
    assert.equal(notes(updated, '0.7.0'), '- New feature.\n- Another change.\n');
    assert.equal(notes(updated, '0.6.0'), '- Previous release.\n');
    assert.equal(prepare(updated, stable, '2026-11-30'), updated);

    for (const tag of ['0.7.0-beta.1', 'v0.7.0-rc.1']) {
        const release = releaseVersion(tag);
        assert.equal(release.npmTag, 'next');
        assert.equal(prepare(readme, release, '2026-11-29'), readme);
    }
    assert.throws(() => notes(updated, 'Unreleased'), /empty/);
    for (const tag of ['v0.07.0', 'v0.7', 'v0.7.0-alpha', 'v0.7.0-rc.01']) {
        assert.throws(() => releaseVersion(tag), /Unsupported/);
    }
});

function releaseFixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'node-red-release-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const repo = path.join(root, 'repo');
    const remote = path.join(root, 'remote.git');
    const output = path.join(root, 'output');
    fs.mkdirSync(repo);
    const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    git('init', '-b', 'main');
    git('init', '--bare', remote);
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.invalid');
    git('remote', 'add', 'origin', remote);
    const pkg = { name: 'node-red-release-test', version: '0.6.0', scripts: { check: 'node --version', test: 'node --version' } };
    fs.writeFileSync(path.join(repo, 'README.md'), readme);
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pkg, null, 4) + '\n');
    fs.writeFileSync(path.join(repo, 'package-lock.json'), JSON.stringify({
        name: pkg.name, version: pkg.version, lockfileVersion: 2, packages: { '': { name: pkg.name, version: pkg.version } }
    }, null, 4) + '\n');
    fs.mkdirSync(path.join(repo, 'scripts'));
    for (const script of ['release-metadata.js', 'prepare_tag_release.sh']) {
        fs.copyFileSync(path.join(__dirname, '../scripts', script), path.join(repo, 'scripts', script));
    }
    git('add', '.');
    git('commit', '-m', 'Initial');
    const tip = git('rev-parse', 'HEAD');
    const tag = 'v0.7.0';
    git('tag', '-a', tag, '-m', tag);
    git('push', '-u', 'origin', 'main', tag);
    const oldTag = git('rev-parse', 'refs/tags/' + tag);
    const run = () => spawnSync('bash', ['scripts/prepare_tag_release.sh'], {
        cwd: repo, encoding: 'utf8', env: {
            ...process.env, RELEASE_TAG: tag, DEFAULT_BRANCH: 'main', GITHUB_OUTPUT: output,
            npm_config_cache: path.join(root, 'npm-cache')
        }
    });
    const remoteRef = ref => git('--git-dir=' + remote, 'rev-parse', ref);
    return { repo, remote, git, run, remoteRef, tip, oldTag, tag };
}

test('tag preparation updates both remote refs and all version fields', t => {
    const fixture = releaseFixture(t);
    const result = fixture.run();
    assert.equal(result.status, 0, result.stderr);
    const head = fixture.git('rev-parse', 'HEAD');
    assert.notEqual(head, fixture.tip);
    assert.equal(fixture.remoteRef('refs/heads/main'), head);
    assert.equal(fixture.remoteRef('refs/tags/v0.7.0'), head);
    const json = name => JSON.parse(fs.readFileSync(path.join(fixture.repo, name)));
    assert.equal(json('package.json').version, '0.7.0');
    assert.equal(json('package-lock.json').version, '0.7.0');
    assert.equal(json('package-lock.json').packages[''].version, '0.7.0');
    assert.match(fs.readFileSync(path.join(fixture.repo, 'README.md'), 'utf8'), /### 0\.7\.0 \(\d{4}-\d{2}-\d{2}\)/);
});

test('atomic release push keeps branch and tag unchanged when tag update is rejected', t => {
    const fixture = releaseFixture(t);
    fs.writeFileSync(path.join(fixture.remote, 'hooks', 'update'), '#!/bin/sh\ncase "$1" in refs/tags/*) exit 1;; esac\n', { mode: 0o755 });
    assert.notEqual(fixture.run().status, 0);
    assert.equal(fixture.remoteRef('refs/heads/main'), fixture.tip);
    assert.equal(fixture.remoteRef('refs/tags/v0.7.0'), fixture.oldTag);
});

test('a tag behind the default branch is rejected before updating either ref', t => {
    const fixture = releaseFixture(t);
    fixture.git('commit', '--allow-empty', '-m', 'New default branch tip');
    fixture.git('push', 'origin', 'main');
    const advanced = fixture.git('rev-parse', 'HEAD');
    fixture.git('checkout', '--detach', fixture.tag);
    const result = fixture.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /current default branch tip/);
    assert.equal(fixture.remoteRef('refs/heads/main'), advanced);
    assert.equal(fixture.remoteRef('refs/tags/v0.7.0'), fixture.oldTag);
});
