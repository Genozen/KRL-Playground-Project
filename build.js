// Build: bundles src/*.js (and three.js) into one self-contained dist/index.html
// and renders docs/KRL-reference.md into the in-app Help tab.
const fs = require('fs');
const { marked } = require('marked');
const esbuild = require('esbuild');

const order = ['math.js', 'krl.js', 'robot.js', 'cell.js', 'sim.js', 'programs.js', 'app.js'];
const js = order.map(f => `// ---- ${f} ----\n` + fs.readFileSync('src/' + f, 'utf8')).join('\n');
// app.js holds the only import lines: hoist them to the top of the combined module
const imports = js.match(/^import .*$/gm).join('\n');
const body = js.replace(/^import .*$/gm, '');
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/combined.mjs', imports + '\n' + body);
esbuild.buildSync({ entryPoints: ['build/combined.mjs'], bundle: true, format: 'esm', minify: true, target: 'es2022', outfile: 'build/bundle.mjs', legalComments: 'none' });
const bundled = fs.readFileSync('build/bundle.mjs', 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

// KRL reference -> HTML, with GitHub-style heading ids (prefixed to avoid clashing with page ids)
const slug = t => t.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9 -]/g, '').trim().replace(/ /g, '-');
marked.use({
  renderer: {
    heading(text, level) { return `<h${level} id="ref-${slug(text)}">${text}</h${level}>\n`; },
    link(href, title, text) { return href.startsWith('#') ? `<a href="${href}">${text}</a>` : `<a href="${href}" target="_blank" rel="noopener">${text}</a>`; },
  },
});
const md = fs.readFileSync('docs/KRL-reference.md', 'utf8');
const refHtml = marked.parse(md);

const html = fs.readFileSync('src/index.html', 'utf8')
  .replace('<!--__KRLREF__-->', () => refHtml)
  .replace('/*__SCRIPTS__*/', () => bundled);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
