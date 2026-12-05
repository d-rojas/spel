import { defineConfig } from 'vite';

// base './' keeps asset links relative, so the build works from any subpath
// (e.g. https://<user>.github.io/spel/) as well as from a custom domain.
export default defineConfig({
  base: './',
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA || 'local').slice(0, 7)),
  },
  test: { environment: 'node' },
});
