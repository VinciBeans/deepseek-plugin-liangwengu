/**
 * Build the two liangwengu bundles.
 *
 * Each package gets its own pair of artifacts and its own stamp:
 *   packages/<pkg>/lib/index.js   — node half (ESM), the host-side plugin body
 *   packages/<pkg>/lib/client.js  — browser half, a closure-factory CJS bundle in
 *                                   the exact shape the DSH client module system
 *                                   expects: window.__ModuleLoader__.load({ id, factory })
 *                                   with platform modules (react, @deepseek-ai/*)
 *                                   external — they resolve at runtime from the
 *                                   loader module table.
 *   packages/<pkg>/lib/types/**   — .d.ts for both halves
 *
 * The stamp is a hash of the package's own sources plus the inlined
 * `packages/core` sources: a core edit belongs to every bundle's identity.
 * Two packages therefore carry different stamps, which is what makes "the two
 * halves on disk disagree" observable instead of a mystery.
 *
 * esbuild is driven through its native binary rather than the JS API: the JS API
 * starts a long-lived service process over a pipe, which confined environments
 * deny (spawn EPERM). The CLI produces byte-identical output.
 */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'

const require = createRequire(import.meta.url)
// Resolve the compiler script and run it through the current node executable:
// a bare `spawnSync('tsc')` cannot resolve node_modules/.bin shims on Windows
// (only .cmd/.ps1 wrappers exist there), so this keeps the build cross-platform.
const TSC = require.resolve('typescript/bin/tsc')

/**
 * The native esbuild executable for this platform. The JS wrapper package
 * (`esbuild`) resolves it through a platform-specific optional dependency.
 */
function esbuildBinary() {
  const platform = {
    win32: { x64: 'win32-x64', arm64: 'win32-arm64' },
    darwin: { x64: 'darwin-x64', arm64: 'darwin-arm64' },
    linux: { x64: 'linux-x64', arm64: 'linux-arm64' },
  }[process.platform]?.[process.arch]
  if (platform === undefined) throw new Error(`unsupported platform: ${process.platform}/${process.arch}`)
  const candidates = [
    `@esbuild/${platform}/esbuild.exe`,
    `@esbuild/${platform}/bin/esbuild`,
  ]
  for (const candidate of candidates) {
    try {
      return require.resolve(candidate)
    } catch {
      // try the next layout
    }
  }
  throw new Error(`esbuild binary not found for ${platform}; run npm install`)
}

const ESBUILD = esbuildBinary()


const PACKAGES = [
  {
    // The one installable bundle. Its sources inline all three internal packages.
    dir: '.',
    id: 'liangwengu',
    node: 'src/index.ts',
    browser: 'src/client.tsx',
    roots: ['src', 'packages/core/src', 'packages/timeslot/src', 'packages/balance/src'],
  },
  {
    // Internal package, built only so its own test suites can load real artifacts.
    dir: 'packages/timeslot',
    id: '@liangwengu/timeslot',
    node: 'src/index.ts',
    browser: 'src/client.tsx',
    roots: ['packages/timeslot/src', 'packages/core/src'],
  },
  {
    dir: 'packages/balance',
    id: '@liangwengu/balance',
    node: 'src/index.ts',
    browser: 'src/client.tsx',
    roots: ['packages/balance/src', 'packages/core/src'],
  },
]

/** Every TypeScript source below a root, in a stable order. */
async function sourceFiles(root) {
  const found = []
  for (const entry of (await readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(root, entry.name)
    if (entry.isDirectory()) found.push(...await sourceFiles(full))
    else if (/\.tsx?$/.test(entry.name)) found.push(full)
  }
  return found
}

/**
 * Source-identity stamp: a short hash over the POSIX-relative path and the
 * contents of every source file, with line endings normalised so a CRLF
 * checkout and an LF checkout of the same commit stamp identically. Each path
 * is prefixed with its root, so two files cannot collide across roots.
 */
async function sourceStamp(roots) {
  const hash = createHash('sha256')
  for (const root of roots) {
    for (const file of await sourceFiles(root)) {
      hash.update(`${root}/${relative(root, file).split(sep).join('/')}`)
      hash.update('\0')
      hash.update((await readFile(file, 'utf8')).replace(/\r\n/g, '\n'))
      hash.update('\0')
    }
  }
  return hash.digest('hex').slice(0, 8)
}

/**
 * Make an emitted artifact independent of where its dependencies live.
 *
 * esbuild namespaces inlined CommonJS modules by their resolved path, so a build
 * that reaches dependencies through a junction or a private install directory
 * (`.deps/node_modules/...`) writes that prefix into the artifact. CI installs at
 * the standard path and would then produce different bytes for identical sources,
 * failing the committed-artifact gate. Folding the prefix back to
 * `node_modules/` keeps the artifact a function of the sources alone.
 * @param file - emitted artifact path.
 */
async function normalizeArtifact(file) {
  const source = await readFile(file, 'utf8')
  const normalized = source.replace(/(^|[^A-Za-z0-9_.\-])\.deps\/node_modules\//g, '$1node_modules/')
  if (normalized !== source) await writeFile(file, normalized)
}
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.error) {
    console.error(`${command} spawn failed:`, result.error)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const built = []

for (const pkg of PACKAGES) {
  // Only the stamp is a build-time define. The DSH client version the account
  // transport reports is a committed constant (packages/balance/src/client/
  // dsh-version.ts): injecting it here would make the committed artifacts depend
  // on the build host and break the "fresh build matches lib/**" gate.
  const stamp = await sourceStamp(pkg.roots)
  const define = [`--define:__LWGU_STAMP__=${JSON.stringify(stamp)}`]

  await mkdir(`${pkg.dir}/lib`, { recursive: true })
  // tsc only writes the declarations it can see; it never removes those of a
  // deleted or renamed source. Without this wipe, a removed component keeps
  // shipping a stale .d.ts (and `files` then packs it into the tarball).
  await rm(`${pkg.dir}/lib/types`, { recursive: true, force: true })

  // ── node half ───────────────────────────────────────────────────────────
  run(ESBUILD, [
    `${pkg.dir}/${pkg.node}`,
    '--bundle',
    '--format=esm',
    '--platform=node',
    `--outfile=${pkg.dir}/lib/index.js`,
    ...define,
    '--log-level=info',
  ])
  await normalizeArtifact(`${pkg.dir}/lib/index.js`)

  // ── browser half ────────────────────────────────────────────────────────
  run(ESBUILD, [
    `${pkg.dir}/${pkg.browser}`,
    '--bundle',
    '--format=cjs',
    '--platform=browser',
    '--jsx=automatic',
    `--outfile=${pkg.dir}/lib/client.js`,
    ...define,
    '--external:react',
    '--external:react/jsx-runtime',
    '--external:react-dom',
    '--external:@deepseek-ai/*',
    '--banner:js=window.__ModuleLoader__.load({ id: ' + JSON.stringify(pkg.id)
      + ', factory: (require) => { var module = { exports: {} }; var exports = module.exports;'
      + ' Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });',
    '--footer:js=return module.exports; } });',
    '--log-level=info',
  ])
  await normalizeArtifact(`${pkg.dir}/lib/client.js`)

  // ── type declarations ───────────────────────────────────────────────────
  // rootDir is `packages`, so emitted paths keep their package prefix:
  // packages/<pkg>/lib/types/<pkg>/src/*.d.ts + lib/types/core/src/*.d.ts.
  run(process.execPath, [TSC, '-p', `${pkg.dir}/tsconfig.build.json`])

  built.push(`${pkg.id} (stamp ${stamp})`)
}

console.log(`build complete:\n  ${built.join('\n  ')}`)
