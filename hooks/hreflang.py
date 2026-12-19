"""Declare hreflang between the Chinese and English version of the same topic.

Site layout is ``{cn,en}/topic<N>/`` (complete edition) and ``{cn,en}/core/topic<N>/``
(Core edition), so the counterpart URL is obtained by swapping the first path segment.
Never let an exception break the build.
"""
from __future__ import annotations

import re

_PAGE = re.compile(r"^(cn|en)/(core/)?topic(\d+)/$")


def on_post_page(output: str, page, config) -> str:
    try:
        match = _PAGE.match((page.url or "").lstrip("/"))
        if not match or "</head>" not in output:
            return output
        lang, edition, n = match.groups()
        edition = edition or ""
        base = (config.get("site_url") or "").rstrip("/")
        cn = f"{base}/cn/{edition}topic{n}/"
        en = f"{base}/en/{edition}topic{n}/"
        links = (
            f'<link rel="alternate" hreflang="zh-Hans" href="{cn}">\n'
            f'<link rel="alternate" hreflang="en" href="{en}">\n'
            f'<link rel="alternate" hreflang="x-default" href="{en}">\n'
        )
        return output.replace("</head>", links + "</head>", 1)
    except Exception:
        return output
