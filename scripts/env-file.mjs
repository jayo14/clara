/** Reading and adding to .env.local without ever changing a value that is already there. */

export function readEnv(text) {
  const found = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) found[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return found;
}

/** Adds each missing or empty setting. Returns the new text and the names it added. */
export function addMissing(text, wanted) {
  const have = readEnv(text);
  const added = [];
  let next = text;
  for (const [name, value] of Object.entries(wanted)) {
    if (have[name]) continue;
    added.push(name);
    const empty = new RegExp(`^${name}=[ \\t]*$`, "m");
    if (empty.test(next)) next = next.replace(empty, () => `${name}=${value}`);
    else next += `${next === "" || next.endsWith("\n") ? "" : "\n"}${name}=${value}\n`;
  }
  return { text: next, added };
}
