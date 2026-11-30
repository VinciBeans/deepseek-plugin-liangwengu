/**
 * The DSH client build this plugin was verified against.
 *
 * The official account service expects `AccountClientMetadata.version` to be the
 * *host* client version, and it rejects an empty one. The value is a committed
 * constant rather than a build argument or `process.env` read, because the
 * bundles are committed artifacts: a value supplied at build time would make
 * `lib/**` depend on who ran the build, and CI's "committed artifacts match a
 * fresh build" gate would fail for reasons that have nothing to do with code.
 *
 * Bump this when a new DSH release is verified against the contract, in the same
 * commit as that verification.
 */
export declare const DSH_CLIENT_VERSION = "0.2.2-rc.5";
