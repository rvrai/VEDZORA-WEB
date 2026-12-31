from html.parser import HTMLParser
from pathlib import Path
import re
import os
root=Path('dist')
class Page(HTMLParser):
    def __init__(self): super().__init__(); self.ids=set(); self.refs=[]; self.h1=0; self.control_ids=set(); self.labels=set(); self.nav=None; self.navs={}; self.dock_current=0; self.menu_current=0
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        assert not any(k.startswith('on') for k in a), (t, a)
        if t=='nav':
            self.nav=a.get('aria-label')
            self.navs.setdefault(self.nav,[])
        if t=='a' and self.nav in {'Menu navigation','Primary navigation'}:
            self.navs[self.nav].append((a.get('data-nav-id'),a.get('href'),a.get('aria-current')))
        if t=='h1': self.h1+=1
        if 'id' in a:
            assert a['id'] not in self.ids,a['id']
            self.ids.add(a['id'])
            if t in {'textarea','select','input'}: self.control_ids.add(a['id'])
        if t=='label': self.labels.add(a.get('for'))
        if t in ('a','link','script','img'): self.refs.extend(a[k] for k in ('href','src') if k in a)
    def handle_endtag(self,t):
        if t=='nav': self.nav=None
# OAuth fallback is not a marketing page; verify it under a stricter isolated contract.
callback=root/'fyers/callback.html'
association=root/'.well-known/assetlinks.json'
if (root/'sitemap.xml').is_file():
    import json
    assert callback.is_file() and association.is_file()
    html=callback.read_text()
    assert 'name="robots" content="noindex,nofollow"' in html and 'name="referrer" content="no-referrer"' in html
    assert not re.search(r'<(?:script|form|iframe|link|img|a)\b',html,re.I)
    assert '/fyers/callback' not in (root/'sitemap.xml').read_text()
    assert json.loads(association.read_text())==[{'relation':['delegate_permission/common.handle_all_urls'],'target':{'namespace':'android_app','package_name':'in.vedzora.collector','sha256_cert_fingerprints':['CF:D5:D9:D5:0C:34:B0:B2:23:8D:3C:82:B9:46:A3:7D:65:04:2C:5D:B0:4E:5F:0D:E8:60:D2:F3:33:0A:0B:52']}}]
    policy=(root/'_headers').read_text().split('/fyers/callback\n',1)[1].split('\n/.well-known/',1)[0]
    assert 'Cache-Control: no-store' in policy and 'Referrer-Policy: no-referrer' in policy
else:
    assert not callback.exists() and not association.exists()
pages=sorted(p for p in root.rglob('*.html') if p!=callback)
blog_live = (root/'blog/author/index.html').is_file()
assert len(pages)==(9 if blog_live else 8), pages
blog = (root/'blog/index.html').read_text()
assert 'name="robots" content="noindex' in blog
if blog_live:
    author = (root/'blog/author/index.html').read_text()
    css = (root/'community.css').read_text()
    public_scope = re.escape('.subpage .sub.community[data-community=public]')
    assert re.search(public_scope+r'\s*\{[^}]*font-size:\.75rem',css)
    assert re.search(public_scope+r' h1\s*\{[^}]*font-size:1rem;',css)
    assert re.search(public_scope+r' :is\(h2,h3\)\s*\{[^}]*font-size:\.875rem;',css)
    assert re.search(r'@media \(width > 800px\)\{\s*'+public_scope+r' h1\{font-size:1\.125rem\}\s*'+public_scope+r' :is\(h2,h3\)\{font-size:1rem\}\s*\}',css)
    assert 'data-community="public"' in blog and 'data-community="author"' in author
    assert 'class="author-workspace" hidden' in author and 'class="author-upload"' in author
    assert 'name="robots" content="noindex' in author and author.count('data-format=')==11
    assert 'Photos are compressed to WebP before uploading' in author
    assert author.count('data-blog-auth-form=')==1 and 'data-blog-auth-form="login"' in author
    assert 'data-blog-auth-mode="signup"' in author and 'data-blog-auth-mode="login"' in author
    assert 'class="author-entry-layout"' in author and 'class="author-story"' in author
    assert 'data-author-view="loading"' in author and 'data-author-heading' in author
    assert author.count('id="blog-auth-email"')==1 and author.count('id="blog-auth-password"')==1
    assert author.count('data-pet-target')==1 and 'class="auth-real-progress" aria-hidden="true"' in author
    assert 'data-password-toggle aria-label="Show password" aria-pressed="false" aria-controls="blog-auth-password"' in author
    assert 'data-password-hint' in author and 'data-auth-motion' in author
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
    assert (root/'llms.txt').is_file()
    discovery=(root/'llms.txt').read_text()
    assert discovery.startswith('# Vedzora\n')
    assert 'https://vedzora.com/services/android/' in discovery
    assert 'https://vedzora.com/contact/' in discovery
    assert not re.search(r'admin[.-]|/owner|/blog/author|/public/|/api/',discovery)
    sitemap=(root/'sitemap.xml').read_text()
    assert all(url in sitemap or url=='https://vedzora.com/sitemap.xml' for url in re.findall(r'\((https://vedzora\.com/[^)]*)\)',discovery))
    if not os.environ.get('VEDZORA_CONTENT_FILE') and not os.environ.get('VEDZORA_API_ORIGIN'):
        import json
        schema=re.search(r'<script type="application/ld\+json">(.*?)</script>',(root/'index.html').read_text())
        assert schema and {item['@type'] for item in json.loads(schema.group(1))['@graph']}=={'Organization','WebSite'}
else:
    assert not (root/'llms.txt').exists()
parsed={}
for f in pages:
    s=f.read_text()
    p=Page();p.feed(s);parsed[f]=p
    assert p.h1==1 and 'main' in p.ids and p.control_ids<=p.labels,f
    assert p.navs['Primary navigation']==p.navs['Menu navigation'],(f,p.navs)
    routes=p.navs['Primary navigation']
    assert routes and routes[0][:2]==('home','/index.html'),(f,routes)
    assert all(identifier and url for identifier,url,current in routes),(f,routes)
    assert sum(current is not None for _,_,current in routes)==1,(f,routes)
    assert 'class="desktop"' not in s and 'class="dock" aria-label="Primary navigation"' in s,f
    assert 'class="mobile menu-drawer"' in s and 'id="theme-switch"' in s,f
    assert 'class="glass-tool search-jump"' not in s and 'class="glass-icon icon-search"' not in s,f
    header=s.split('<header class="header">',1)[1].split('</header>',1)[0]
    assert 'aria-label="Find a service"' not in header and header.count('class="glass-tool')==1 and 'aria-label="Menu"' in header,f
    assert 'src="/theme-init.js"' in s and 'src="/design-shell.mjs"' in s and 'href="/liquid-glass.css"' in s,f
    assert s.count('data-pet-anchor aria-hidden="true"')==1 and s.count('data-pet aria-hidden="true"')==1,f
    assert 'href="/pet.css"' in s and 'src="/pet.mjs"' in s and 'class="pet-sprite"' in s,f
    assert s.count('data-companion-toggle aria-label="Show companion"')==1,f
    assert s.count('id="ved-pet-shell"')==1 and s.count('class="pet-eyes"')==1,f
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
# Payment support is production homepage-only and contains no payment initiation or client script.
support_qr=root/'assets/upi-support.png'
assert (root/'sitemap.xml').is_file()==support_qr.is_file()
if support_qr.is_file():
    import hashlib
    assert hashlib.sha256(support_qr.read_bytes()).hexdigest()=='37bd512bf84a1fbc176ff602880d4c29d88cf88873575aab83beb40623e840aa'
    assert home.count('id="support"')==1 and home.count('id="support-heading"')==1
    support=home.split('<section class="wrap support-section"',1)[1].split('</section>',1)[0]
    assert 'Help Us Build New' in support and 'rvrai1998@oksbi' in support and 'RAJ VAIBHAV RAI' in support
    assert 'Verify the recipient name in your UPI app before paying.' in support
    assert 'src="/assets/upi-support.png"' in support and 'width="540" height="540"' in support
    assert '<label for="support-upi-id">' in support and 'readonly' in support
    assert not re.search(r'<(?:script|form|iframe|button|a)\b|upi://|\bam=',support,re.I)
    assert home.index('id="support"')>home.index('<section class="wrap band">')
    assert home.index('id="support"')<home.index('<footer class="footer">')
else:
    assert 'id="support"' not in home and 'rvrai1998@oksbi' not in home
for page in pages:
    if page!=root/'index.html':
        assert 'id="support"' not in page.read_text() and 'rvrai1998@oksbi' not in page.read_text()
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
assert re.search(r'animation:circuit-depth[^;}]*\b1\b',css)
assert '[data-hero-motion]' in css and not re.search(r'animation:(?:circuit-depth|travel-current)[^;}]*infinite',css)
assert re.search(r'\[data-hero-motion\] \.hero-art\{animation:none\}',css)
assert 'animation-timeline:view()' in css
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
work=(root/'work/index.html').read_text()
if 'data-work-empty' in work:
    for page in (home,work):
        assert 'data-work-empty' in page and 'class="work-reel"' not in page and 'data-reel-prev' not in page
else:
    assert 'data-reel-track id="home-references"' in home and 'data-reel-track id="work-references"' in work
    if work.count('class="proof"')>1:
        assert 'data-reel-prev' in work and 'data-reel-next' in work and work.count('data-reel-page=')>=2
if not os.environ.get('VEDZORA_CONTENT_FILE'):
    for page in pages:
        public=page.read_text()
        assert 'Prior employer work at Rupyz' not in public and 'Prior TechAhead work on Kido Protect' not in public and 'Photo grids for print' not in public,page
    assert 'data-work-empty' in home and 'data-work-empty' in work
glass=(root/'liquid-glass.css').read_text()
assert 'env(safe-area-inset-bottom,0px)' in glass and 'position:fixed' in glass
assert ':root[data-theme=day]' in glass and 'prefers-reduced-motion:reduce' in glass
assert 'mask-composite:intersect' in glass and 'overflow:hidden;overflow:clip;background:transparent;border:0' in glass
assert 'transparent 52%,var(--bg) 100%' in glass and 'var(--bg) 0%,transparent 18%,transparent 82%,var(--bg) 100%' in glass
print(f'{len(pages)} pages passed local navigation, markup, metadata and enquiry checks')

# Exercise the exact production owner template gate before deploying.
import runpy
owner_config=runpy.run_path('scripts/configure-site-owner.py')
template=Path('wrangler.community.example.toml').read_text()
configure=owner_config['configure']
for stage in ('production','staging','testing'):
    for ready, version in (('true','0009'),('false','0008')):
        built=configure(template,stage,ready,version)
        assert ('"/fyers/callback"' in built)==(stage=='production')
        assert ('"/.well-known/assetlinks.json"' in built)==(stage=='production')
        assert 'SITE_PUBLIC_SUBMISSIONS = "off"' in built
        assert '"/owner-assets/*"' in built
        assert ('SITE_ADMIN_ENABLED = "on"' in built)==(ready=='true')
        assert ('"/blog/*"' in built)==(ready=='true')
