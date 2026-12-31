// A stand-in AI assistant for the Review tests (decision 0050): started by the Terminal tab as a
// custom command, it reads the MCP configuration ComboDeck wrote, then answers each prompt line
// through the local API named by the COMBODECK_AI_ variables, as the MCP server would: it replies
// to the comment, changes an object, writes a file in its folder and finishes the change.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const port = process.env.COMBODECK_AI_PORT;
const token = process.env.COMBODECK_AI_TOKEN;
let configured = false;
try {
  const server = JSON.parse(readFileSync(process.argv[2] ?? '', 'utf8')).mcpServers?.combodeck;
  configured = Boolean(server?.command && server.args?.includes('mcp') && server.env?.COMBODECK_AI_TOKEN === token);
} catch {
  configured = false;
}

async function api(method, path, body) {
  const res = await fetch(`http://127.0.0.1:${port}/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return res.json();
}

process.stdout.write(`fake assistant ready (mcp ${configured ? 'configured' : 'missing'})\r\n> `);
const rl = createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  const id = /comment (comment-[\w-]+)/.exec(line)?.[1];
  if (!id) {
    process.stdout.write('no comment named\r\n> ');
    return;
  }
  const comment = await api('GET', `comments/${id}`);
  const slide = await api('GET', `slides/${comment.slide}`);
  const target = slide.objects.find((o) => o.owner !== 'human');
  // Pictures as get_slide asks for them: the slide with an object outlined, and a sharp crop of it.
  const png = async (q) => {
    const res = await fetch(`http://127.0.0.1:${port}/v1/slides/${comment.slide}/png?${q}`, { headers: { authorization: `Bearer ${token}` } });
    const bytes = new Uint8Array(await res.arrayBuffer());
    return res.ok && bytes[1] === 0x50 ? new DataView(bytes.buffer).getUint32(16) : 0;
  };
  const full = await png(`outline=${target.id}`);
  const crop = await png(`region=${target.id}`);
  process.stdout.write(`pictures ${full > 0 && crop > 0 ? 'ok' : 'failed'}\r\n`);
  await api('POST', `comments/${id}/reply`, { text: 'I faded the first object.' });
  await api('POST', 'commands', [{ command: 'object.update', args: { slide: comment.slide, id: target.id, props: { opacity: 0.25 } } }]);
  writeFileSync('fake-output.txt', 'made by the fake assistant\n');
  await api('POST', 'change/finish', { summary: 'Faded the first object' });
  process.stdout.write(`answered ${id}\r\n> `);
});
