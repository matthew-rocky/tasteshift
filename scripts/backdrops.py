"""Resolve TMDB image paths only. Never store credentials or re-host images."""
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ART = re.compile(r'^/[a-zA-Z0-9_-]{10,60}\.(?:jpg|png)$')
API = 'https://api.themoviedb.org/3/movie/'
PUBLIC = 'https://posterflix.vercel.app/api/movie-posters?'
PREFIX = 'https://image.tmdb.org/t/p/original'
TOKEN = os.environ.get('TMDB_READ_TOKEN')


def lookup(m):
    try:
        if TOKEN:
            request = Request(API + str(m['tmdb']), headers={'Authorization':'Bearer '+TOKEN})
        else:
            request = Request(PUBLIC + urlencode({'query':m['title']+' '+m['release'][:4]}))
        with urlopen(request, timeout=9) as response:
            result = json.loads(response.read(1500000))
        if TOKEN:
            if result.get('id') == m['tmdb'] and ART.fullmatch(result.get('backdrop_path') or ''):
                return result['backdrop_path']
            return
        if result.get('media_type')!='movie' or str(result.get('media_id'))!=str(m['tmdb']):
            return
        images = result['images']['backdrops']
        if isinstance(images, dict):
            # Prefer title-free backdrops on top of the hero's own typography.
            labels = [k for k in images if k.lower().replace('_',' ') in
                      ('null','none','no language','xx','und','unknown','n/a','without text','no text','neutral','')]
            labels.append('en')
            images = [v for k in dict.fromkeys(labels+list(images)) for v in images.get(k,[])]
        for url in images:
            if isinstance(url,str) and url.startswith(PREFIX) and ART.fullmatch(url[len(PREFIX):]):
                return url[len(PREFIX):]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return
    finally:
        time.sleep(.35)


def public_still(m):
    # Resolve ambiguous names through the film's own TMDB page and use only
    # its public widescreen preview. Never treat a poster as a landscape.
    try:
        url = 'https://www.themoviedb.org/movie/' + str(m['tmdb'])
        with urlopen(url, timeout=8) as response:
            page = response.read(250000).decode('utf8','ignore')
        match = re.search(r'https://media\.themoviedb\.org/t/p/w1920_and_h800_multi_faces(/[-\w]+\.jpg)',page)
        if match and ART.fullmatch(match[1]):
            return match[1]
    except OSError:
        pass
    finally:
        time.sleep(.45)


if __name__ == '__main__':
    dest = Path('data/catalog.json')
    data = json.loads(dest.read_text(encoding='utf8'))
    missing = sorted((m for m in data['movies'] if not m['backdrop']),
                     key=lambda m:-m['popularity'])
    added = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for m, path in zip(missing, pool.map(lookup,missing)):
            if path:
                m['backdrop'] = path
                added += 1
    print('Coverage', added, 'additional TMDB backdrops for', len(missing), 'movies')
    for m in [m for m in missing if not m['backdrop']][:25]:
        m['backdrop'] = public_still(m) or ''
    print('Coverage',sum(bool(m['backdrop']) for m in data['movies']),'total widescreen stills')
    dest.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n',encoding='utf8')
