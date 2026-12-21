from html.parser import HTMLParser
from pathlib import Path
import re
root=Path('dist')
class Page(HTMLParser):
    def __init__(self): super().__init__(); self.ids=set(); self.refs=[]; self.h1=0; self.control_ids=set(); self.labels=set()
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        assert not any(k.startswith('on') for k in a), (t, a)
        if t=='h1': self.h1+=1
        if 'id' in a:
            assert a['id'] not in self.ids,a['id']
            self.ids.add(a['id'])
            if t in {'textarea','select','input'}: self.control_ids.add(a['id'])
        if t=='label': self.labels.add(a.get('for'))
        if t in ('a','link','script','img'): self.refs.extend(a[k] for k in ('href','src') if k in a)
pages=sorted(root.rglob('*.html'))
blog_live = (root/'blog/author/index.html').is_file()
assert len(pages)==(9 if blog_live else 8), pages
blog = (root/'blog/index.html').read_text()
assert 'name="robots" content="noindex' in blog
if blog_live:
    author = (root/'blog/author/index.html').read_text()
    assert 'data-community="public"' in blog and 'data-community="author"' in author
    assert 'class="author-workspace" hidden' in author and 'class="author-upload"' in author
    assert 'name="robots" content="noindex' in author and author.count('data-format=')==11
    assert 'Photos are compressed to WebP before uploading' in author
    assert 'data-blog-auth-form="signup"' in author and 'data-blog-auth-form="login"' in author
    assert 'Check your inbox' in author and 'data-blog-auth-notice' in author
    assert 'data-blog-auth-form="verify"' not in author and 'one-time-code' not in author
    assert 'Continue with Google' not in author
    assert (root/'blog-auth-ui.mjs').is_file()
    assert 'blog-ui.mjs' in blog and 'blog-ui.mjs' in author and 'editor.mjs' in author
else:
    assert 'No articles published yet' in blog and not (root/'blog-ui.mjs').exists()
assert all('href="/blog/index.html"' in f.read_text() for f in pages)
if (root/'sitemap.xml').is_file():
    assert 'https://vedzora.com/blog/' not in (root/'sitemap.xml').read_text()
parsed={}
for f in pages:
    s=f.read_text()
    p=Page();p.feed(s);parsed[f]=p
    assert p.h1==1 and 'main' in p.ids and p.control_ids<=p.labels,f
    for k in ('name="description"','name="viewport"','Content-Security-Policy'):
        assert k in s,(f,k)
for f,p in parsed.items():
    for url in p.refs:
        if url.startswith(('https://','mailto:')): continue
        key,_,anchor=url.partition('#')
        target=root/key.lstrip('/') if key else f
        assert target.is_file(),(f,url)
        if anchor: assert anchor in parsed[target].ids,(f,url)
home = (root/'index.html').read_text()
assert home.count('<section class="wrap band">') == 1, 'Expected one project-enquiry CTA on the home page'
css = (root/'studio.css').read_text()
assert 'prefers-reduced-motion:no-preference' in css and 'prefers-reduced-motion:reduce' in css
assert '<g class="circuit-nodes"' in home and 'class="wrap section home-services"' in home
assert '<body class="home"' in home and 'id="hero-circuit-network"' in home
assert '<svg class="hero-art"' in home and home.count('class="trace-signal trace-') >= 3
assert '<h1 class="hero-title"><span class="hero-word">' in home
assert all('class="motion-toggle"' not in f.read_text() and 'Reduce decorative motion' not in f.read_text() for f in pages)
assert '.motion-setting' not in css and '.motion-toggle' not in css
assert 'class="word-signal" aria-hidden="true"' in home and home.count('class="nav-pill"') == 2
assert '@keyframes word-decode-signal' in css and 'transform-origin:top right;animation:menu-open-at-trigger' in css
assert re.search(r'animation:circuit-depth[^;}]*infinite',css)
assert 'animation-name:circuit-depth-mobile' in css and css.count('linear infinite') >= 3
assert '@view-transition{navigation:auto}' in css and 'prefers-reduced-motion:reduce' in css
assert home.count('class="chapter-transition chapter-') >= 3
assert home.count('class="chapter-traces"') == home.count('class="chapter-transition chapter-')
assert all('class="route-circuit"' in f.read_text() for f in pages)
assert (root/'motion.js').is_file()
assert '.home-services .services{--cell-pad:' in css
js=(root/'studio.js').read_text()
assert 'encodeURIComponent' in js and 'rvr@vedzora.com' in js and '.innerHTML' not in js
assert 'frame-ancestors' in (root/'_headers').read_text()
assert ('noindex' in (root/'index.html').read_text()) == ('Disallow: /' in (root/'robots.txt').read_text())
monogram = root/'assets/vedzora-wire-monogram.webp'
favicon = root/'assets/vedzora-favicon.png'
assert monogram.read_bytes()[:4] == b'RIFF' and monogram.read_bytes()[8:12] == b'WEBP'
assert favicon.read_bytes()[:8] == b'\x89PNG\r\n\x1a\n' and favicon.read_bytes()[25] == 6 # RGBA PNG
assert not (root/'assets/vedzora-mark.svg').exists()
for page in pages:
    html = page.read_text()
    assert html.count('aria-label="Vedzora home"') == 2, page
    assert html.count('src="/assets/vedzora-wire-monogram.webp"') == 2, page
    assert 'rel="icon" type="image/png" sizes="64x64" href="/assets/vedzora-favicon.png"' in html, page
import json
finder_index = json.loads((root/'service-index.json').read_text())
assert len(finder_index) == 3 and {entry['id'] for entry in finder_index} == {'android','commerce','automation'}
for entry in finder_index:
    assert entry['title'] and entry['description'] and (root/entry['path'].lstrip('/')/'index.html').is_file(), entry
assert home.count('id="service-finder"') == 1
assert 'Browse all services' in home and 'class="finder-skeleton" aria-hidden="true" hidden' in home
assert 'aria-labelledby="finder-clear-title" aria-describedby="finder-clear-note"' in home
assert 'id="finder-clear-confirm"' in home and 'id="finder-clear-hold"' in home
assert 'class="circuit-viewport"' in home and 'class="magnetic-mark" aria-hidden="true"' in home
for page in pages:
    if page != root/'index.html': assert 'service-finder.mjs' not in page.read_text(), page
print(f'{len(pages)} pages passed local navigation, markup, metadata and enquiry checks')
