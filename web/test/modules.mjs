// Prints {text, modules} JSON lines for decode.py: every test string as a module string of 0/1.
import { modules } from "../site/code128.js";
const texts = process.argv.slice(2);
for (const t of texts) {
  const m = modules(t);
  console.log(JSON.stringify({ text: t, modules: m ? m.map((b) => (b ? 1 : 0)).join("") : null }));
}
