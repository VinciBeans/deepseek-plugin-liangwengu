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
import { mkdir, readdir, readFile } from 'node:fs/promises'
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

/**
 * The DSH version the browser half reports to the official account service
 * (api-design §7). It is the *host* version, never this package's own version,
 * and it must be supplied explicitly: guessing it silently would attribute the
 * plugin's balance traffic to a client build that never made it.
 */
function dshVersion() {
  const flag = process.argv.find(argument => argument.startsWith('--dsh-version='))
  const value = flag?.slice('--dsh-version='.length) ?? process.env.DSH_CLIENT_VERSION
  return value === undefined || value === '' ? undefined : value
}

const PACKAGES = [
  {
    dir: 'packages/timeslot',
    id: '@liangwengu/timeslot',
    node: 'src/index.ts',
    browser: 'src/client.tsx',
    // No account path, so no client metadata to report.
    needsDshVersion: false,
  },
  {
    dir: 'packages/balance',
    id: '@liangwengu/balance',
    node: 'src/index.ts',
    browser: 'src/client.tsx',
    // The account transport reports DSH_CLIENT_VERSION; without it the account
    // path degrades to "unavailable" instead of lying about the client build.
    needsDshVersion: true,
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

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.error) {
    console.error(`${command} spawn failed:`, result.error)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const version = dshVersion()
const built = []

for (const pkg of PACKAGES) {
  if (pkg.needsDshVersion && version === undefined) {
    console.warn(`[${pkg.id}] --dsh-version / DSH_CLIENT_VERSION not set: the account path will report itself unavailable`)
  }

  const stamp = await sourceStamp([`${pkg.dir}/src`, 'packages/core/src'])
  const define = [`--define:__LWGU_STAMP__=${JSON.stringify(stamp)}`]
  if (pkg.needsDshVersion && version !== undefined) {
    define.push(`--define:process.env.DSH_CLIENT_VERSION=${JSON.stringify(version)}`)
  }

  await mkdir(`${pkg.dir}/lib`, { recursive: true })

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

  // ── type declarations ───────────────────────────────────────────────────
  // rootDir is `packages`, so emitted paths keep their package prefix:
  // packages/<pkg>/lib/types/<pkg>/src/*.d.ts + lib/types/core/src/*.d.ts.
  run(process.execPath, [TSC, '-p', `${pkg.dir}/tsconfig.build.json`])

  built.push(`${pkg.id} (stamp ${stamp})`)
}

console.log(`build complete:\n  ${built.join('\n  ')}`)
