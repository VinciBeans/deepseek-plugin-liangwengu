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
  // The single installable bundle. The internal packages (core / timeslot /
  // balance) are private source libraries now: they carry no dsh metadata, so
  // they cannot be installed as separate plugins by mistake.
  // One package, two component rows; `rows` are the ids that must both exist.
  { dir: '.', name: 'liangwengu', rows: ['梁文谷·峰谷时段', '梁文谷·余额'] },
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
  for (const entry of ['lib', 'cordis.patch.yml', 'locale', 'icon.svg', 'docs/DETAIL.md']) {
    check(manifest.files?.includes(entry), `files ships ${entry}`)
  }

  // The patch row's `name` must be the package name, and the row id is what the
  // plugin page shows.
  const patch = readFileSync(join(pkg.dir, 'cordis.patch.yml'), 'utf8')
  check(patch.includes(`name: '${pkg.name}'`), `patch row names the package ${pkg.name}`)
  check((patch.match(/^\s+- id:/gm) ?? []).length === 2, 'patch inserts exactly two component rows')
  for (const row of pkg.rows) check(patch.includes(row), `patch row ${row} is present`)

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
  // One bundle carries both halves: neither half may leak in as a package
  // reference (they are inlined), and both slot ids must be present.
  // esbuild emits ASCII-only output, so CJK literals arrive as \xHH / \uHHHH
  // escapes; decode before matching rather than re-encoding the needles.
  const decoded = client
    .replace(/\\x([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  for (const id of ['梁文谷·峰谷时段', '梁文谷·余额']) {
    check(decoded.includes(id), `browser artifact registers ${id}`)
  }  for (const internal of ['@liangwengu/timeslot', '@liangwengu/balance', '@liangwengu/core']) {
    check(!client.includes(internal), `internal package ${internal} is inlined, not referenced by name`)
  }
}
console.log('')

console.log(`\n${failures === 0 ? 'acceptance audit passed' : `acceptance audit FAILED (${failures})`}`)
process.exit(failures === 0 ? 0 : 1)
