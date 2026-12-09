import { run } from './worker.js';
const buffers = (o, out = []) => {
  if (ArrayBuffer.isView(o)) out.push(o.buffer);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) buffers(v, out);
  return out;
};
onmessage = ({ data: { id, kind, lot } }) => {
  try {
    const result = run(kind, lot);
    postMessage({ id, result }, [...new Set(buffers(result))]);
  } catch (e) {
    postMessage({ id, error: String(e?.stack || e) });
  }
};
