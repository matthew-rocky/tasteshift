"""Build a stable ratings core and an additive weekly selection of new releases."""
import argparse
import csv
import json
import math
import re
from datetime import date
from io import TextIOWrapper
from pathlib import Path
from zipfile import ZipFile


GENRES = {'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary',
          'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery',
          'Romance', 'Science Fiction', 'Thriller', 'War', 'Western'}
ART = re.compile(r'^/[a-zA-Z0-9_-]{10,60}\.(?:jpg|png)$')
PINNED = {'you can see everything', 'i play rocky', 'taylor swift: the eras tour',
          'the hunger games: sunrise on the reaping', 'project hail mary',
          'interstellar', 'the great gatsby', 'hamilton', 'the grand budapest hotel',
          'taylor swift: the 1989 world tour - live', 'the housemaid'}
DATA = Path('data/catalog.json')


def clean(v):
    return ' '.join(v.split()).replace('<', '‹').replace('>', '›')


def read_movie(r, today, keep):
    r.setdefault('adult','false')
    r.setdefault('backdrop_path','')
    r['poster_path'] = '/' + r['poster_path'].split('/')[-1]
    if r['adult'].lower() not in ('false', '0') or r['status'] != 'Released':
        return
    release = r['release_date']
    if not release or release > today or len(release) != 10:
        return
    if not ART.fullmatch(r['poster_path']):
        return
    tid = int(r['id'])
    title = clean(r['title'])
    anchor = tid in keep or tid==1160164 or title.lower() in PINNED
    votes = int(float(r['vote_count']))
    if not anchor and (votes < (150 if release < '2024' else 12) or len(title) > 95):
        return
    genres = [('Sci-Fi' if g == 'Science Fiction' else g) for g in
              (genre.strip() for genre in re.split('[,|]',r['genres'])) if g in GENRES]
    runtime = round(float(r['runtime']))
    plot = clean(r['overview'])
    avg = round(float(r['vote_average']), 2)
    pop = round(float(r['popularity']), 3)
    if not genres or not (45 <= runtime <= 360) or not title or not plot:
        return
    if not 0 < avg <= 10 or not math.isfinite(pop) or votes < 1:
        return
    date.fromisoformat(release)
    return dict(tmdb=tid, title=title, release=release, minutes=runtime, genres=genres,
                plot=plot[:1197]+'…' if len(plot) > 1200 else plot,
                poster=r['poster_path'], backdrop=r['backdrop_path'] if ART.fullmatch(r['backdrop_path']) else '',
                imdb=float(r['imdb_rating']) if re.fullmatch(r'[0-9]+(?:[.][0-9]+)?',r['imdb_rating']) and 0<float(r['imdb_rating'])<=10 else None,
                cast=clean(', '.join(r['cast'].split(',')[:3]))[:150],
                tmdbScore=avg, votes=votes, popularity=pop,
                imdbId=r['imdb_id'] if re.fullmatch(r'tt[0-9]+', r['imdb_id']) else '')


def select(archive, stills, today, keep, old):
    all_films = {}
    with ZipFile(archive) as z:
        name = next(n for n in z.namelist() if n.endswith('.csv'))
        stamp = date(*z.getinfo(name).date_time[:3]).isoformat()
        with z.open(name) as source:
            for row in csv.DictReader(TextIOWrapper(source, encoding='utf-8-sig', newline='')):
                try:
                    m = read_movie(row, today, keep)
                except (ValueError, TypeError, AttributeError):
                    continue
                if m:
                    all_films[m['tmdb']] = m
    print('Summary',len(all_films), 'eligible titles')
    with ZipFile(stills) as z:
        name = next(n for n in z.namelist() if n.endswith('.csv'))
        with z.open(name) as source:
            for row in csv.DictReader(TextIOWrapper(source,encoding='utf-8-sig',newline='')):
                if not row['id'].isdigit():
                    continue
                tid = int(row['id'])
                if tid not in all_films:
                    continue
                if row['adult'].lower() == 'true':
                    del all_films[tid]
                elif ART.fullmatch(row['backdrop_path']):
                    all_films[tid]['backdrop'] = row['backdrop_path']
    by_votes = sorted(all_films.values(), key=lambda m: (-m['votes'], m['tmdb']))
    before = [m for m in by_votes if m['release'] <= '2023-10-12']
    modern = [m for m in by_votes if m['release'] > '2023-10-12']
    if len(before) < 1000 or len(modern) < 400 or len(all_films) < 5000:
        raise ValueError(f'Incomplete TMDB snapshot {len(before)} historical {len(modern)} recent')
    chosen = {m['tmdb']: all_films.get(m['tmdb'], m) for m in old}
    def add(items):
        chosen.update((m['tmdb'], m) for m in items)
    if not old:
        add(before[:1050])
        add([m for m in before if m['release'] >= '2019'][:180])
        add([m for m in before if m['release'] < '1980'][:65])
        add([m for m in before if m['tmdb'] in keep or m['title'].lower() in PINNED])
    add([m for m in by_votes if m['tmdb']==1160164 or m['title'].lower().startswith('taylor swift | the eras tour')])
    add([m for m in modern if m['title'].lower() in PINNED])
    add(modern[:280])
    add(sorted(modern, key=lambda m: -m['popularity'])[:180])
    for y in range(max(2024,int(today[:4])-2), int(today[:4])+1):
        add([m for m in modern if m['release'].startswith(str(y))][:120])
    add(sorted([m for m in modern if m['votes'] >= 25 and m['tmdbScore'] >= 5.5],
               key=lambda m: m['release'], reverse=True)[:70])
    movies = list(chosen.values())
    carried = {m['tmdb']:m['backdrop'] for m in old if m['backdrop']}
    for m in movies:
        # Keep the reviewed widescreen version when the bulk export still
        # points at pre-release promotional art.
        if m['tmdb'] in carried:
            m['backdrop'] = carried[m['tmdb']]
    if len(movies) < 1400 or not keep.issubset(chosen):
        raise ValueError(f'Missing films {sorted(keep-set(chosen))} or catalog too small')
    print('Coverage',sum(bool(m['backdrop']) for m in movies),'backdrops',sum(m['release']>='2026' for m in movies),'2026 films',sum(bool(m['imdb']) for m in movies),'IMDb scores')
    print('Selected', len(movies), 'films. Source date', stamp)
    print('Examples', [(m['title'],m['release']) for m in movies if m['title'].lower() in PINNED])
    return dict(asOf=stamp, source='alanvourch/tmdb-movies-daily-updates', movies=movies)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('metadata', type=Path)
    cli.add_argument('stills', type=Path)
    cli.add_argument('ids', type=Path)
    args = cli.parse_args()
    previous = json.loads(DATA.read_text(encoding='utf8')) if DATA.exists() else {}
    required = set(map(int, re.findall(r'themoviedb.org/movie/(\d+)', Path('FILMS.md').read_text(encoding='utf8'))))
    assert len(required) == 24
    catalog = select(args.metadata, args.stills, date.today().isoformat(), required, previous.get('movies', []))
    if previous and catalog['asOf'] < previous['asOf']:
        raise ValueError('Older than last export')
    DATA.write_text(json.dumps(catalog, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n', encoding='utf8')
    args.ids.write_text(json.dumps([m['tmdb'] for m in catalog['movies']]), encoding='utf8')
