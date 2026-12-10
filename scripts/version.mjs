#!/usr/bin/env node
// Easelkeep's single source of truth for version numbers.
//
//   node scripts/version.mjs check [tag]      verify every manifest agrees (and matches the tag)
//   node scripts/version.mjs bump <part|x.y.z> bump everything and open a changelog section
//   node scripts/version.mjs notes [version]  print that version's changelog section
//
// Versions follow Semantic Versioning. Release tags are `v<version>`.
// Build numbers are separate: CI passes EASELKEEP_BUILD_NUMBER (the
// workflow run number) to the build, which shows it in Settings → About.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = (p) => join(root, p);
const read = (p) => readFileSync(file(p), 'utf8');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function sources() {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const cargo = read('Cargo.toml').match(
    /\[workspace\.package\][^[]*?\nversion\s*=\s*"([^"]+)"/s,
  )?.[1];
  const cargoLock = read('Cargo.lock');
  const lockVersion = (name) =>
    cargoLock.match(
      new RegExp(`\\[\\[package\\]\\]\\nname = "${name}"\\nversion = "([^"]+)"`),
    )?.[1];
  const tauri = JSON.parse(read('src-tauri/tauri.conf.json')).version;
  return {
    'package.json': pkg.version,
    'package-lock.json': lock.version,
    'package-lock.json (root package)': lock.packages?.['']?.version,
    'Cargo.toml [workspace.package]': cargo,
    'Cargo.lock (easelkeep)': lockVersion('easelkeep'),
    'Cargo.lock (easelkeep-core)': lockVersion('easelkeep-core'),
    'tauri.conf.json': tauri === '../package.json' ? pkg.version : tauri,
  };
}

function changelogSection(version) {
  const text = read('CHANGELOG.md');
  const start = text.search(new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\]`, 'm'));
  if (start < 0) return null;
  const rest = text.slice(start);
  const next = rest.slice(3).search(/^## \[/m);
  const section = next < 0 ? rest : rest.slice(0, next + 3);
  return section.replace(/^\[[^\]]+\]: .*$/gm, '').trim();
}

function check(tag) {
  const found = sources();
  const version = found['package.json'];
  if (!SEMVER.test(version ?? '')) fail(`package.json version "${version}" is not semantic`);
  let ok = true;
  for (const [where, v] of Object.entries(found)) {
    const good = v === version;
    ok &&= good;
    console.log(`${good ? '✔' : '✖'} ${where.padEnd(34)} ${v ?? '(missing)'}`);
  }
  if (!ok) fail(`versions disagree; run "npm run version:bump ${version}" to realign them`);
  if (tag) {
    const clean = tag.replace(/^refs\/tags\//, '');
    if (clean !== `v${version}`) fail(`tag ${clean} does not match version v${version}`);
    console.log(`✔ tag ${clean} matches`);
  }
  if (!changelogSection(version)) fail(`CHANGELOG.md has no "## [${version}]" section`);
  console.log(`✔ CHANGELOG.md has a section for ${version}`);
}

function next(current, part) {
  if (SEMVER.test(part)) return part;
  const [, maj, min, pat] = current.match(SEMVER).map(Number);
  if (part === 'major') return `${maj + 1}.0.0`;
  if (part === 'minor') return `${maj}.${min + 1}.0`;
  if (part === 'patch') return `${maj}.${min}.${pat + 1}`;
  fail(`unknown bump "${part}"; use major, minor, patch or an exact x.y.z`);
}

function bump(part) {
  if (!part) fail('usage: version.mjs bump <major|minor|patch|x.y.z>');
  const pkg = JSON.parse(read('package.json'));
  const current = pkg.version;
  const version = next(current, part);

  pkg.version = version;
  writeFileSync(file('package.json'), `${JSON.stringify(pkg, null, 2)}\n`);

  const lock = JSON.parse(read('package-lock.json'));
  lock.version = version;
  if (lock.packages?.['']) lock.packages[''].version = version;
  writeFileSync(file('package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`);

  writeFileSync(
    file('Cargo.toml'),
    read('Cargo.toml').replace(
      /(\[workspace\.package\][^[]*?\nversion\s*=\s*)"[^"]+"/s,
      `$1"${version}"`,
    ),
  );
  let cargoLock = read('Cargo.lock');
  for (const name of ['easelkeep', 'easelkeep-core']) {
    cargoLock = cargoLock.replace(
      new RegExp(`(\\[\\[package\\]\\]\\nname = "${name}"\\nversion = )"[^"]+"`),
      `$1"${version}"`,
    );
  }
  writeFileSync(file('Cargo.lock'), cargoLock);

  if (version !== current || !changelogSection(version)) {
    const today = new Date().toISOString().slice(0, 10);
    let log = read('CHANGELOG.md');
    if (!changelogSection(version)) {
      log = log.replace(
        /^## \[Unreleased\][ \t]*$/m,
        `## [Unreleased]\n\n## [${version}] - ${today}`,
      );
    }
    log = log.replace(
      /^\[Unreleased\]: (.*)\/compare\/v[^.]+\.[^.]+\.[^.]+\.\.\.HEAD$/m,
      (_m, base) =>
        `[Unreleased]: ${base}/compare/v${version}...HEAD\n[${version}]: ${base}/compare/v${current}...v${version}`,
    );
    writeFileSync(file('CHANGELOG.md'), log);
  }
  console.log(`Easelkeep ${current} → ${version}`);
  console.log('Next: describe the release in CHANGELOG.md, then');
  console.log(
    `  git commit -am "Release ${version}" && git tag -a v${version} -m "Easelkeep ${version}" && git push --follow-tags`,
  );
}

function notes(version) {
  const v = version ?? JSON.parse(read('package.json')).version;
  const section = changelogSection(v.replace(/^v/, ''));
  if (!section) fail(`no changelog section for ${v}`);
  // Drop the heading; the release title already carries the version.
  process.stdout.write(`${section.split('\n').slice(1).join('\n').trim()}\n`);
}

const [command, arg] = process.argv.slice(2);
if (command === 'check')
  check(arg ?? (process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined));
else if (command === 'bump') bump(arg);
else if (command === 'notes') notes(arg);
else fail('usage: version.mjs <check [tag]|bump <part>|notes [version]>');
