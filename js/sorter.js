import { CUT_SLACK, MIN_SCORE, MIN_MARGIN, NEAREST, MAX_REFS_PER_NODE } from './config.js';
import { getNodes, getAllItems, updateNode, updateItem } from './db.js';
import { embed } from './models.js';
import { softSplits } from './splitter.js';

export function cosine(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

export function rankNodes(vec, nodes, items) {
  return nodes.map((node) => {
    const own = items
      .filter((i) => i.nodeId === node.id && i.confirmed && i.vec)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_REFS_PER_NODE);
    const nearest = [node.anchorVec, ...(node.exampleVecs || []), ...own.map((i) => i.vec)]
      .filter(Boolean)
      .map((ref) => cosine(vec, ref))
      .sort((a, b) => b - a)
      .slice(0, NEAREST);
    return { nodeId: node.id, score: nearest.reduce((a, b) => a + b, 0) / (nearest.length || 1) };
  }).sort((a, b) => b.score - a.score);
}

export function decide(ranked) {
  const [top, second] = ranked;
  const clear = top && top.score >= MIN_SCORE && (!second || top.score - second.score >= MIN_MARGIN);
  return clear
    ? { status: 'confident', nodeId: top.nodeId, candidates: [] }
    : { status: 'unsure', nodeId: null, candidates: ranked.slice(0, 2).map((r) => r.nodeId) };
}

export async function ensureVectors() {
  const [nodes, items] = await Promise.all([getNodes(), getAllItems()]);
  for (const n of nodes) {
    const patch = {};
    if (!n.anchorVec) [patch.anchorVec] = await embed([`${n.name}: ${n.description}`]);
    if (!n.exampleVecs && n.examples.length) patch.exampleVecs = await embed(n.examples);
    if (Object.keys(patch).length) await updateNode(n.id, patch);
  }
  for (const i of items) {
    if (i.confirmed && !i.vec) await updateItem(i.id, { vec: (await embed([i.text]))[0] });
  }
}

export async function classify(pieces) {
  await ensureVectors();
  const [nodes, items] = await Promise.all([getNodes(), getAllItems()]);
  const judged = new Map();

  async function judge(text) {
    if (!judged.has(text)) {
      const [vec] = await embed([text]);
      const ranked = rankNodes(vec, nodes, items);
      judged.set(text, { text, vec, ...decide(ranked), topId: ranked[0]?.nodeId, score: ranked[0]?.score });
    }
    return judged.get(text);
  }

  const settled = (x) => x.status === 'confident' || softSplits(x.text).length > 0;

  async function divide(whole, depth = 0) {
    let best = null;
    for (const cut of depth < 4 ? softSplits(whole.text) : []) {
      const [left, right] = [await judge(cut[0]), await judge(cut[1])];
      if (left.topId === right.topId || !settled(left) || !settled(right)) continue;
      const kept = [left, right].find((x) => x.topId === whole.topId);
      if (kept && kept.score < whole.score - CUT_SLACK) continue;
      const total = left.score + right.score;
      if (!best || total > best.total) best = { left, right, total };
    }
    if (!best) return [whole];
    return [...await divide(best.left, depth + 1), ...await divide(best.right, depth + 1)];
  }

  const out = [];
  for (const p of pieces) out.push(...await divide(await judge(p)));
  return out;
}
