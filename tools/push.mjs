// Pushes a folder to a branch of a GitHub repo as a single commit, through the API (no git needed).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const [repo, branch, root, message, ...skip] = process.argv.slice(2);
const token = process.env.GH_TOKEN;
const api = async (method, path, body) => {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method, headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'site-publisher' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok && !(method === 'GET' && r.status === 404)) throw new Error(`${method} ${path}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.status === 404 ? null : r.json();
};
const skipRe = skip.map((s) => new RegExp(s));
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name); const rel = relative(root, full);
    if (skipRe.some((re) => re.test(rel))) continue;
    if (statSync(full).isDirectory()) walk(full); else files.push(rel);
  }
})(root);
const tree = [];
for (const f of files) {
  const blob = await api('POST', '/git/blobs', { content: readFileSync(join(root, f)).toString('base64'), encoding: 'base64' });
  tree.push({ path: f, mode: '100644', type: 'blob', sha: blob.sha });
}
const t = await api('POST', '/git/trees', { tree });
const ref = await api('GET', `/git/ref/heads/${branch}`);
const commit = await api('POST', '/git/commits', { message, tree: t.sha, parents: ref ? [ref.object.sha] : [] });
if (ref) await api('PATCH', `/git/refs/heads/${branch}`, { sha: commit.sha });
else await api('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
console.log(`${branch}: ${files.length} files, commit ${commit.sha.slice(0, 7)}`);
