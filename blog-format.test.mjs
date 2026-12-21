import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderBlogDraft,authorTools} from './src/blog-format.mjs';
test('renders headings, emphasis, code, lists, quotes and patterns',()=>{
 const sample='## Guide\n\n**Bold** or *italic* and \x60code\x60\n\n- first\n- second\n\n1. step\n\n> quote\n\n:::pattern Adapter\nExplain why.\n:::\n\n\x60\x60\x60js\nif (a < b) run();\n\x60\x60\x60';
 const html=renderBlogDraft(sample);
 for(const part of ['<h2>Guide</h2>','<strong>Bold</strong>','<em>italic</em>','<code>code</code>','<ul>','<ol>','<blockquote>','<h3>Adapter</h3>','class="language-js"','a &lt; b']) assert.ok(html.includes(part),part);
 assert.equal(Object.keys(authorTools).length,11);
});
test('treats markup and unsupported schemes as non-executable content',()=>{
 const html=renderBlogDraft('<script>alert(1)</script>\n\n[x](javascript:foo)\n\n<a onclick="x">\n\n[docs](https://vedzora.com/blog/)');
 assert.doesNotMatch(html,/<script|href="javascript|<a onclick/);
 assert.match(html,/&lt;script&gt;/);
 assert.match(html,/rel="ugc nofollow noreferrer" href="https:\/\/vedzora.com\/blog\//);
 assert.throws(()=>renderBlogDraft('x'.repeat(100001)),RangeError);
});

