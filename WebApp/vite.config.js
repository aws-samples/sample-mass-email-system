import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/**
 * Resolve the short commit hash for the code being built, in priority order:
 *   1. VITE_GIT_COMMIT   - explicit override, set by the deploy script or CI.
 *   2. .git              - available when building from a clone (local dev).
 *   3. CODEBUILD_RESOLVED_SOURCE_VERSION - only when it is actually a git SHA;
 *      with an S3 pipeline source it holds an S3 object version id instead.
 */
function resolveGitCommit(env) {
  const override = env.VITE_GIT_COMMIT;
  // Shorten full SHAs, but pass through already-short values such as "17db6f4-dirty".
  if (override) return /^[0-9a-f]{40}$/i.test(override) ? override.slice(0, 7) : override;

  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    // Not a git checkout (for example, an unzipped CodeBuild source artifact).
  }

  const codebuild = process.env.CODEBUILD_RESOLVED_SOURCE_VERSION;
  if (codebuild && /^[0-9a-f]{40}$/i.test(codebuild)) return codebuild.slice(0, 7);

  return 'unknown';
}

export default defineConfig(({ mode }) => {
  // Merges .env / .env.[mode] files with matching process.env vars, so the
  // deploy script can bake values in via .env.production before zipping.
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  const appVersion = env.VITE_APP_VERSION || pkg.version;
  const buildTime = env.VITE_BUILD_TIME || new Date().toISOString();
  const gitCommit = resolveGitCommit(env);

  return {
    plugins: [react()],
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __BUILD_TIME__: JSON.stringify(buildTime),
      __GIT_COMMIT__: JSON.stringify(gitCommit),
    },
    build: {
      outDir: 'build',
    },
    server: {
      port: 3000,
      open: true,
    },
  };
});
