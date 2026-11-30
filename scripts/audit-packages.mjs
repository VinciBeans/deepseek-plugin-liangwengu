/**
 * Pre-install acceptance audit for both bundles.
 *
 * Checks what can be proven without touching the running profile: the manifest
 * shape an installer reads, every `exports` target existing on disk, the patch
 * row matching the package name, the version gates, and that neither bundle's
 * browser artifact contains the other's surface. Prints one line per check and
 * exits non-zero on the first failure, so it can gate a release.
 */
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const PACKAGES = [
  { dir: 'packages/timeslot', name: '@liangwengu/timeslot', row: '梁文谷·峰谷时段' },
  { dir: 'packages/balance', name: '@liangwengu/balance', row: '梁文谷·余额' },
]

let failures = 0
const check = (ok, what) => {
  if (!ok) failures += 1
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`)
  return ok
}

for (const pkg of PACKAGES) {
  const manifestPath = join(pkg.dir, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  console.log(`\n== ${pkg.name} ==`)

  check(manifest.name === pkg.name, `package name is ${pkg.name}`)
  check(manifest.private !== true, 'is publishable (not private)')
  check(manifest.type === 'module', 'declares "type": "module"')
  check(manifest.dsh?.bundle?.patch === './cordis.patch.yml', 'declares dsh.bundle.patch')
  check(manifest.dsh?.client?.platform === 'web', 'declares dsh.client.platform = web')
  check(manifest.engines?.dsh === '>=0.2.0', 'engines.dsh is ">=0.2.0"')
  check(manifest.peerDependencies?.['@deepseek-ai/cordis'] === '>=4.1.0', 'peer cordis is ">=4.1.0"')
  check(manifest.main === 'lib/index.js', 'main points at lib/index.js')

  // Every exports target must exist: an installer resolves these, and a typo
  // here is invisible until someone imports the package. A target is either a
  // string shorthand or a conditions object; a `*` glob is checked by directory.
  for (const [key, value] of Object.entries(manifest.exports ?? {})) {
    if (key === './package.json') continue
    const targets = typeof value === 'string' ? { default: value } : value
    for (const [kind, target] of Object.entries(targets)) {
      if (typeof target !== 'string') continue
      if (target.includes('*')) {
        const dir = target.slice(0, target.lastIndexOf('/'))
        check(existsSync(join(pkg.dir, dir)), `exports["${key}"].${kind} -> ${dir}/ exists (glob)`)
        continue
      }
      check(existsSync(join(pkg.dir, target)), `exports["${key}"].${kind} -> ${target} exists`)
    }
  }

  // `files` is what actually ships; the metadata files must be in it.
  for (const entry of ['lib', 'cordis.patch.yml', 'locale', 'icon.svg', 'docs']) {
    check(manifest.files?.includes(entry), `files ships ${entry}`)
  }

  // The patch row's `name` must be the package name, and the row id is what the
  // plugin page shows.
  const patch = readFileSync(join(pkg.dir, 'cordis.patch.yml'), 'utf8')
  check(patch.includes(`name: '${pkg.name}'`), `patch row names the package ${pkg.name}`)
  check(patch.includes(`id: '${pkg.row}'`), `patch row id is ${pkg.row}`)
  check((patch.match(/^\s+- id:/gm) ?? []).length === 1, 'patch inserts exactly one row')

  // Locale resources the plugin page reads.
  for (const locale of ['zh', 'en']) {
    const path = join(pkg.dir, 'locale', `${locale}.json`)
    if (!check(existsSync(path), `locale/${locale}.json exists`)) continue
    const dict = JSON.parse(readFileSync(path, 'utf8'))
    check(typeof dict.meta?.title === 'string' && dict.meta.title.length > 0, `locale/${locale}.json has meta.title`)
    check(typeof dict.meta?.description === 'string' && dict.meta.description.length > 0, `locale/${locale}.json has meta.description`)
    const detail = dict.meta?.detail
    check(typeof detail === 'string' && existsSync(join(pkg.dir, detail)), `locale/${locale}.json detail -> ${detail} exists`)
  }

  check(existsSync(join(pkg.dir, 'icon.svg')), 'icon.svg exists')
  check(existsSync(join(pkg.dir, 'docs/DETAIL.md')), 'docs/DETAIL.md exists')

  const client = readFileSync(join(pkg.dir, 'lib/client.js'), 'utf8')
  const stamp = /var BUILD_STAMP = "([0-9a-f]{8})"/.exec(client)
  check(stamp !== null, 'browser artifact carries an 8-hex stamp')
  // Independence: neither artifact may carry the other bundle's module id.
  const other = PACKAGES.find(entry => entry !== pkg)
  check(!client.includes(other.name), `browser artifact does not reference ${other.name}`)
  check(!client.includes(other.row), `browser artifact does not reference ${other.row}`)
}

// The two stamps must differ: identical stamps would mean one package never
// picked up its own sources.
const stamps = PACKAGES.map(pkg => /var BUILD_STAMP = "([0-9a-f]{8})"/.exec(readFileSync(join(pkg.dir, 'lib/client.js'), 'utf8'))?.[1])
console.log('')
check(new Set(stamps).size === 2, `the two bundles carry distinct stamps (${stamps.join(' / ')})`)

console.log(`\n${failures === 0 ? 'acceptance audit passed' : `acceptance audit FAILED (${failures})`}`)
process.exit(failures === 0 ? 0 : 1)
