// The production build as the deploy runs it (vite build, its CSS minified strictly), nothing written and public/ left
// out: the dev server and the browser gates take a stylesheet the minifier refuses (a stray brace), the deploy not.
// usage (in web/): node tools/build.mjs; prints PASS, or FAIL with the error and exit 1
import { build } from 'vite';
console.log('PLAN 1');

try {
  await build({ logLevel: 'silent', publicDir: false, build: { write: false } });
  console.log('PASS the production build (vite build) goes through');
} catch (e) {
  console.log(`FAIL the production build: ${e.message}`);
  process.exit(1);
}
