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
            labels = ['null','none','No Language','No language','xx','und','en']
            images = [v for k in dict.fromkeys(labels+list(images)) for v in images.get(k,[])]
        for url in images:
            if isinstance(url,str) and url.startswith(PREFIX) and ART.fullmatch(url[len(PREFIX):]):
                return url[len(PREFIX):]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return
    finally:
        time.sleep(.35)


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
    dest.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n',encoding='utf8')
