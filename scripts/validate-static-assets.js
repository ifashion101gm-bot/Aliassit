import { readFileSync } from 'node:fs';
const requiredFiles = [
  'index.html',
  'src/main.js',
  'src/tradeSystem.js',
  'src/tradeCycle.js',
  'src/styles.css',
];
for (const file of requiredFiles) {
  const contents = readFileSync(file, 'utf8');
  if (!contents.trim()) {
    throw new Error(`${file} is empty`);
  }
}

const html = readFileSync('index.html', 'utf8');
const requiredIds = [
  'overview',
  'watchlist',
  'risk',
  'orders',
  'trade-cycle',
  'cycleStatus',
  'cycleHistory',
  'orderForm',
  'watchlistRows',
];
for (const id of requiredIds) {
  if (!html.includes(`id="${id}"`)) {
    throw new Error(`index.html is missing #${id}`);
  }
}

const hasModuleScript = /<script\s+type="module"\s+src="src\/main\.js"><\/script>/.test(html);
if (!hasModuleScript) {
  throw new Error('index.html must load src/main.js as a module');
}

console.log('Static dashboard assets validated.');
