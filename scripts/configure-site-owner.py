"""Opt-in exact environment host routing; does not provision or mutate Cloudflare."""
from pathlib import Path
import sys
HOSTS = {"testing":"admin-testing.vedzora.com","staging":"admin-staging.vedzora.com","production":"admin.vedzora.com"}
BASE = 'run_worker_first = ["/blog/api/*", "/blog/auth/*", "/owner", "/owner/*", "/owner-assets/*"]'
ACTIVE = 'run_worker_first = ["/", "/index.html", "/services", "/services/*", "/work", "/work/*", "/contact", "/contact/*", "/blog", "/blog/*", "/sitemap.xml", "/service-index.json", "/owner", "/owner/*", "/owner-assets/*", "/public/*", "/robots.txt"]'

def configure(text, environment, ready, version):
    allowed = ("0008", "0009", "0010", "0011") if environment == "staging" else ("0008", "0009")
    if environment not in HOSTS or ready not in ("", "false", "true") or version not in allowed:
        raise ValueError("Invalid owner configuration")
    if ready != "true":
        return text
    if version not in (("0009", "0010", "0011") if environment == "staging" else ("0009",)):
        raise ValueError("Apply and attest migration 0009 before enabling owner studio")
    replacements = {
        BASE: ACTIVE,
        'SITE_ADMIN_ENABLED = "off"': 'SITE_ADMIN_ENABLED = "on"',
        'SITE_CONTENT_ENABLED = "off"': 'SITE_CONTENT_ENABLED = "on"',
        'SITE_ADMIN_ORIGIN = ""': f'SITE_ADMIN_ORIGIN = "https://{HOSTS[environment]}"',
    }
    for before, after in replacements.items():
        if text.count(before) != 1:
            raise ValueError("Owner configuration template mismatch")
        text = text.replace(before, after)
    # Public form submissions are deliberately separate and disabled until Turnstile is verified.
    if 'SITE_PUBLIC_SUBMISSIONS = "off"' not in text:
        raise ValueError("Unexpected public form activation")
    return text

if __name__ == "__main__":
    path, environment, ready, version = sys.argv[1:]
    file = Path(path)
    file.write_text(configure(file.read_text(), environment, ready, version))
