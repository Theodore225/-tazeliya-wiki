/** Match only masks belonging to this topic; no group IDs or account IDs enter mentions. */
export function extractMentions(body: string, aliases: readonly string[]) {
 return aliases.filter(alias => {
  const token = '@' + alias;
  let start = body.indexOf(token);
  while (start !== -1) {
   const next = body[start + token.length];
   if (!next || /[\s，。！？、；：,.!?;:）)」]/u.test(next)) return true;
   start = body.indexOf(token, start + token.length);
  }
  return false;
 });
}
