const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const link = raw => {
  if (!/^https?:\/\//i.test(raw) || /[\s\u0000-\u001F]/u.test(raw)) return null;
  try { const u = new URL(raw); return u.hostname && !u.username && !u.password ? u.href : null; } catch { return null; }
};
const inline = input => {
  const grammar = /\x60([^\x60\n]+)\x60|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\(([^)\n]+)\)/g;
  let output = '', pos = 0;
  for (const match of input.matchAll(grammar)) {
    output += escape(input.slice(pos, match.index));
    const [,code,bold,italic,label,url] = match;
    if (code) output += '<code>'+escape(code)+'</code>';
    else if (bold) output += '<strong>'+escape(bold)+'</strong>';
    else if (italic) output += '<em>'+escape(italic)+'</em>';
    else {
      const href = link(url);
      output += href ? '<a rel="ugc nofollow noreferrer" href="'+escape(href)+'">'+escape(label)+'</a>' : escape(match[0]);
    }
    pos = match.index + match[0].length;
  }
  return output + escape(input.slice(pos));
};

// Deliberately small authoring syntax. All visitor input is escaped; only
// these known tags are emitted. Site-authorized attachments are separate.
export function renderBlogDraft(source) {
  if (typeof source !== 'string' || source.length > 100000) throw new RangeError('Draft must be at most 100,000 characters.');
  const rows = source.replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  const fence = /^\x60\x60\x60([\w+-]{0,20})\s*$/;
  for (let i=0; i<rows.length;) {
    const line = rows[i++];
    if (!line.trim()) continue;
    const code = line.match(fence);
    if (code) {
      const body = [];
      while (i<rows.length && !/^\x60\x60\x60\s*$/.test(rows[i])) body.push(rows[i++]);
      if (i<rows.length) i++;
      html.push('<pre><code'+(code[1] ? ' class="language-'+escape(code[1])+'"' : '')+'>'+escape(body.join('\n'))+'</code></pre>');
      continue;
    }
    const title = line.match(/^(#{2,3})\s+(.+)$/);
    if (title) {
      html.push('<h'+title[1].length+'>'+inline(title[2])+'</h'+title[1].length+'>');
      continue;
    }
    if (line.startsWith(':::pattern ')) {
      const body = [];
      while (i<rows.length && rows[i].trim()!==':::') body.push(rows[i++]);
      if (i<rows.length) i++;
      html.push('<aside class="blog-pattern"><h3>'+inline(line.slice(11))+'</h3><p>'+body.map(inline).join('<br>')+'</p></aside>');
      continue;
    }
    const mode = /^[-*]\s+/.test(line) ? ['ul',/^[-*]\s+/] : /^\d+\.\s+/.test(line) ? ['ol',/^\d+\.\s+/] : null;
    if (mode) {
      const items = [line.replace(mode[1],'')];
      while (i<rows.length && mode[1].test(rows[i])) items.push(rows[i++].replace(mode[1],''));
      html.push('<'+mode[0]+'>'+items.map(item=>'<li>'+inline(item)+'</li>').join('')+'</'+mode[0]+'>');
      continue;
    }
    if (/^>\s?/.test(line)) {
      const items = [line.replace(/^>\s?/,'')];
      while (i<rows.length && /^>\s?/.test(rows[i])) items.push(rows[i++].replace(/^>\s?/,''));
      html.push('<blockquote><p>'+items.map(inline).join('<br>')+'</p></blockquote>');
      continue;
    }
    const para = [line];
    while (i<rows.length && rows[i].trim() && !/^(?:#{2,3}\s|\x60\x60\x60|:::pattern |[-*]\s|\d+\.\s|>)/.test(rows[i])) para.push(rows[i++]);
    html.push('<p>'+para.map(inline).join(' ')+'</p>');
  }
  return html.join('');
}

export const authorTools = Object.freeze({
  bold: ['**','**','bold text'], italic: ['*','*','emphasis'], inline: ['\x60','\x60','code'],
  heading: ['\n## ','\n','Section heading'], subheading: ['\n### ','\n','Subheading'],
  list: ['\n- ','\n','List item'], ordered: ['\n1. ','\n','List item'],
  quote: ['\n> ','\n','Quote'], code: ['\n\x60\x60\x60\n','\n\x60\x60\x60\n','code'],
  pattern: ['\n:::pattern Pattern name\n','\n:::\n','Describe when, why and how to use this pattern.'],
  link: ['[','](https://example.com)','link text']
});

