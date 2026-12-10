// GAS は 1 つのグローバル空間で動くので、TypeScript を 1 ファイルにまとめて gas/dist に出す
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

const dir = new URL('.', import.meta.url).pathname;
mkdirSync(`${dir}dist`, { recursive: true });
await build({
  entryPoints: [`${dir}src/main.ts`],
  outfile: `${dir}dist/Code.js`,
  bundle: true,
  format: 'esm',
  target: 'es2020',
});
copyFileSync(`${dir}appsscript.json`, `${dir}dist/appsscript.json`);
console.log('gas/dist に出力しました');
