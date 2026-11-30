"""Check generated links to subsection anchors, including cross-section backlinks."""
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

DIST = Path("dist")
BASE = "/NeoPropaedia/"


class SectionLinks(HTMLParser):
    def __init__(self, url):
        super().__init__()
        self.url = url
        self.ids = set()
        self.links = set()

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        anchor = attrs.get("id", "")
        if anchor.startswith("outline-"):
            self.ids.add(anchor)
        href = attrs.get("href", "")
        if tag == "a" and "#outline-" in href:
            target = urlsplit(urljoin(self.url, href))
            if not target.netloc and target.path.startswith(BASE + "section/"):
                self.links.add((target.path.rstrip("/"), unquote(target.fragment)))


def main():
    ids = {}
    sources = defaultdict(set)
    for page in DIST.rglob("index.html"):
        url = BASE + page.relative_to(DIST).as_posix().removesuffix("index.html")
        parser = SectionLinks(url)
        html = page.read_text()
        if "#outline-" not in html and not url.startswith(BASE + "section/"):
            continue
        parser.feed(html)
        ids[url.rstrip("/")] = parser.ids
        for target in parser.links:
            sources[target].add(url)

    if not ids or not sources:
        raise SystemExit("No built section links found. Run astro build first.")
    failures = 0
    for (page, fragment), pages in sorted(sources.items()):
        if fragment not in ids.get(page, set()):
            failures += 1
            print(f"{page}#{fragment} referenced by {', '.join(sorted(pages))}")
    if failures:
        raise SystemExit(f"{failures} unresolved subsection destinations")
    print(f"Verified {len(sources)} distinct subsection destinations.")


if __name__ == "__main__":
    main()
