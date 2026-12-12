#!/usr/bin/env python3
"""Build a large Creative Commons catalog plus official YouTube music-video ids.

Audio files stay on Internet Archive (Jamendo / netlabel, CC). Videos are
YouTube embeds only: this script stores public video ids, it does not download media.
"""

from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "prj-module2-api/1.0 (catalog harvest; contact local dev)"
OUT = "/home/haovo/work/prj-module2-api/src/data/bulk-catalog.ts"
TARGET_SONGS = 1200
MAX_TRACKS = 8
WORKERS = 8

SKIP_TITLE = re.compile(
    r"podcast|audiobook|sermon|lecture|interview|radio show|continuous mix|\b(porn|xxx|erotic|nsfw)\b",
    re.I,
)
BAD_VIDEO = re.compile(
    r"reaction|podcast|review|gameplay|highlights|tổng hợp|tong hop|karaoke|playlist|live stream|full album|1 hour|one hour",
    re.I,
)

GENRE_RULES = [
    ("rap", re.compile(r"\brap(?:per)?\b", re.I)),
    ("hiphop", re.compile(r"\bhip[-\s]?hop\b|\bboom[-\s]?bap\b", re.I)),
    ("ballad", re.compile(r"\bballad\b", re.I)),
    ("rnb", re.compile(r"\br\s*&\s*b\b|\brnb\b", re.I)),
    ("rock", re.compile(r"\b(rock|metal|punk|grunge)\b", re.I)),
    ("electronic", re.compile(r"\b(electronic|techno|trance|edm|dubstep|dnb)\b", re.I)),
    ("jazz", re.compile(r"\b(jazz|bossa)\b", re.I)),
    ("blues", re.compile(r"\bblues\b", re.I)),
    ("country", re.compile(r"\bcountry\b", re.I)),
    ("folk", re.compile(r"\b(folk|acoustic|singer-songwriter)\b", re.I)),
    ("classical", re.compile(r"\b(classical|orchestra)\b", re.I)),
    ("ambient", re.compile(r"\b(ambient|chillout|drone)\b", re.I)),
    ("soundtrack", re.compile(r"\b(soundtrack|cinematic)\b", re.I)),
    ("pop", re.compile(r"\bpop\b", re.I)),
]

VIDEO_QUERIES = [
    "nhạc trẻ official mv",
    "nhạc trẻ 2024 official mv",
    "nhạc trẻ 2025 official mv",
    "vpop official music video",
    "sơn tùng m-tp official mv",
    "mono official mv",
    "hieuthuhai official mv",
    "tlinh official mv",
    "wren evans official mv",
    "soobin official mv",
    "hoàng dũng official mv",
    "amee official mv",
    "mỹ tâm official mv",
    "tăng duy tân official mv",
    "đức phúc official mv",
    "erik official mv",
    "min official mv",
    "justatee official mv",
    "rhymastic official mv",
    "low g official mv",
    "bts official mv",
    "newjeans official mv",
    "blackpink official mv",
    "official pop music video",
    "official rock music video",
    "official hip hop music video",
    "official jazz music video",
    "official electronic music video",
]

KNOWN_YOUTUBE = {
    "kJQP7kiw5Fk", "JGwWNGJdvx8", "OPf0YbXqDm0", "fRh_vgS2dFE", "09R8_2nJtjg",
    "YQHsXMglC9A", "RgKAFK5djSk", "9bZkp7q19f0", "4NRXx6U8ABQ", "DyDfgMOUjCI",
    "hTWKbfoikeg", "Zi_XLOBDo_Y", "djV11Xbc914", "fJ9rUzIMcZQ", "gdZLi9oWNZg",
    "1w7OgIMMRc4", "tvTRZJ-4EyI", "H5v3kku4y6Q", "yKNxeF4KMsY", "Llw9Q6akRo4",
    "60ItHLz5WEA", "kXYiU_JCYtU", "pRpeEdMmmQ0", "rYEDA3JcQqw",
}


def fetch(url: str, timeout: int = 40) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "vi,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.read()


def search_archive(query: str, rows: int, page: int) -> list[dict]:
    url = (
        "https://archive.org/advancedsearch.php?q="
        + urllib.parse.quote(query)
        + "&fl[]=identifier&fl[]=title&fl[]=downloads&sort[]=downloads+desc"
        + f"&rows={rows}&page={page}&output=json"
    )
    data = json.loads(fetch(url))
    return data["response"]["docs"]


def slugify(text: str) -> str:
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")[:40] or "unknown"


def parse_length(value: object) -> int | None:
    if value is None:
        return None
    raw = str(value).strip()
    if re.fullmatch(r"\d+(\.\d+)?", raw):
        return int(float(raw))
    parts = raw.split(":")
    if 2 <= len(parts) <= 3 and all(part.isdigit() for part in parts):
        nums = [int(part) for part in parts]
        if len(nums) == 2:
            return nums[0] * 60 + nums[1]
        return nums[0] * 3600 + nums[1] * 60 + nums[2]
    return None


def parse_date(value: object) -> str:
    raw = str(value or "")
    match = re.search(r"(19|20)\d{2}(?:-\d{2}-\d{2}|-\d{2})?", raw)
    if not match:
        return "2010-01-01"
    found = match.group(0)
    if len(found) == 4:
        return f"{found}-01-01"
    if len(found) == 7:
        return f"{found}-01"
    return found


def text_of(node: object) -> str:
    if isinstance(node, dict):
        if isinstance(node.get("simpleText"), str):
            return node["simpleText"]
        runs = node.get("runs")
        if isinstance(runs, list) and runs and isinstance(runs[0], dict):
            return str(runs[0].get("text") or "")
    return ""


def parse_views(text: str) -> int:
    raw = text.lower().replace("\xa0", " ")
    match = re.search(r"([\d]+(?:[.,]\d+)?)\s*(tỷ|ty|tỉ|triệu|tr|m|b|nghìn|nghin|n|k)?", raw)
    if not match:
        return 0
    number, suffix = match.group(1), match.group(2) or ""
    if suffix:
        value = float(number.replace(",", "."))
        mult = {
            "tỷ": 1_000_000_000, "ty": 1_000_000_000, "tỉ": 1_000_000_000, "b": 1_000_000_000,
            "triệu": 1_000_000, "tr": 1_000_000, "m": 1_000_000,
            "nghìn": 1_000, "nghin": 1_000, "n": 1_000, "k": 1_000,
        }[suffix]
        return int(value * mult)
    digits = re.sub(r"[^\d]", "", number)
    return int(digits) if digits else 0


def parse_clock(text: str) -> int | None:
    return parse_length(text.strip())


def genre_for(blob: str) -> str:
    for name, pattern in GENRE_RULES:
        if pattern.search(blob):
            return name
    return "other"


def clean_title(filename: str, creator: str) -> str:
    base = filename.rsplit("/", 1)[-1]
    base = re.sub(r"\.mp3$", "", base, flags=re.I)
    parts = [part for part in re.split(r"[-_]+", base) if part]
    while parts and re.fullmatch(r"\d+", parts[0]):
        parts.pop(0)
    joined = re.sub(r"\s+", " ", " ".join(parts)).strip()
    creator_norm = re.sub(r"[-_]+", " ", creator).strip()
    creator_norm = re.sub(r"\s+", " ", creator_norm)
    if creator_norm and joined.lower().startswith(creator_norm.lower()):
        joined = joined[len(creator_norm):].strip(" -")
    joined = re.sub(r"^\d+\s+", "", joined).strip(" -")
    return re.sub(r"\s+", " ", joined)[:140]


def quote_file(name: str) -> str:
    return urllib.parse.quote(name, safe="")


def harvest_item(identifier: str) -> dict | None:
    try:
        payload = json.loads(fetch(f"https://archive.org/metadata/{urllib.parse.quote(identifier)}"))
    except Exception as error:
        print("meta fail", identifier, type(error).__name__)
        return None
    meta = payload.get("metadata") or {}
    license_url = str(meta.get("licenseurl") or "")
    if "creativecommons.org" not in license_url:
        return None
    title = str(meta.get("title") or identifier)
    if SKIP_TITLE.search(title):
        return None
    creator = meta.get("creator") or "Unknown artist"
    if isinstance(creator, list):
        creator = creator[0] if creator else "Unknown artist"
    creator = str(creator).strip() or "Unknown artist"
    subject = meta.get("subject") or ""
    if isinstance(subject, list):
        subject = " ".join(str(part) for part in subject)
    files = []
    for entry in payload.get("files") or []:
        name = str(entry.get("name") or "")
        if not name.lower().endswith(".mp3"):
            continue
        if "64kb" in name.lower():
            continue
        size = int(entry.get("size") or 0)
        length = parse_length(entry.get("length"))
        if length is None or length < 75 or length > 540:
            continue
        if size < 400_000 or size > 18_000_000:
            continue
        files.append((name, length, size))
    names = {name for name, _, _ in files}
    kept = []
    for name, length, size in files:
        if "vbr" in name.lower():
            alt = re.sub(r"[_\-\s]*vbr", "", name, flags=re.I)
            if alt in names:
                continue
        track_title = clean_title(name, creator)
        if len(track_title) < 2:
            continue
        kept.append((name, length, track_title))
    kept.sort(key=lambda row: row[0].lower())
    kept = kept[:MAX_TRACKS]
    if not kept:
        return None
    return {
        "identifier": identifier,
        "title": title[:140],
        "creator": creator[:80],
        "license": license_url,
        "date": parse_date(meta.get("date") or meta.get("publicdate") or meta.get("year")),
        "downloads": int(meta.get("downloads") or 0),
        "genre": genre_for(f"{title} {creator} {subject}"),
        "tracks": kept,
    }


def collect_identifiers() -> list[str]:
    queries = [
        'identifier:jamendo-* AND mediatype:audio AND licenseurl:*creativecommons* AND format:MP3 AND (vietnam OR vietnamese OR việt OR "nhac viet")',
        "identifier:jamendo-* AND mediatype:audio AND licenseurl:*creativecommons* AND format:MP3",
        "mediatype:audio AND collection:netlabels AND licenseurl:*creativecommons* AND format:MP3",
    ]
    pages = [1, 3, 2]
    seen: list[str] = []
    known = set()
    for query, page_count in zip(queries, pages):
        for page in range(1, page_count + 1):
            try:
                docs = search_archive(query, 100, page)
            except Exception as error:
                print("search fail", page, type(error).__name__, error)
                continue
            for doc in docs:
                identifier = str(doc.get("identifier") or "")
                label = str(doc.get("title") or "")
                if not identifier or identifier in known or SKIP_TITLE.search(label):
                    continue
                known.add(identifier)
                seen.append(identifier)
            print("identifiers", len(seen), "page", page)
            time.sleep(0.2)
    return seen


def harvest_audio() -> list[dict]:
    identifiers = collect_identifiers()
    albums: list[dict] = []
    songs = 0
    step = 40
    for offset in range(0, len(identifiers), step):
        batch = identifiers[offset : offset + step]
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            futures = [pool.submit(harvest_item, identifier) for identifier in batch]
            for future in as_completed(futures):
                item = future.result()
                if item:
                    albums.append(item)
                    songs += len(item["tracks"])
        print("progress albums", len(albums), "songs", songs)
        if songs >= TARGET_SONGS:
            break
    albums.sort(key=lambda album: album["downloads"], reverse=True)
    trimmed: list[dict] = []
    kept_songs = 0
    for album in albums:
        trimmed.append(album)
        kept_songs += len(album["tracks"])
        if kept_songs >= TARGET_SONGS:
            break
    print("kept albums", len(trimmed), "songs", kept_songs)
    return trimmed


def walk_videos(node: object, found: list[dict]) -> None:
    if isinstance(node, dict):
        if "videoId" in node and "title" in node and "lengthText" in node:
            found.append(node)
        for value in node.values():
            walk_videos(value, found)
    elif isinstance(node, list):
        for value in node:
            walk_videos(value, found)


def youtube_search(query: str) -> list[dict]:
    url = "https://www.youtube.com/results?search_query=" + urllib.parse.quote(query) + "&sp=EgIQAQ%3D%3D"
    html = fetch(url, timeout=30).decode("utf-8", "replace")
    marker = "ytInitialData"
    start = html.find(marker)
    if start < 0:
        return []
    brace = html.find("{", start)
    depth = 0
    end = brace
    for index, char in enumerate(html[brace:], brace):
        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                end = index + 1
                break
    data = json.loads(html[brace:end])
    nodes: list[dict] = []
    walk_videos(data, nodes)
    rows = []
    for node in nodes:
        video_id = str(node.get("videoId") or "")
        if len(video_id) != 11 or video_id in KNOWN_YOUTUBE:
            continue
        title = text_of(node.get("title"))
        channel = text_of(node.get("ownerText")) or text_of(node.get("longBylineText"))
        duration = parse_clock(text_of(node.get("lengthText")))
        if not title or duration is None or duration < 60 or duration > 480:
            continue
        if BAD_VIDEO.search(title):
            continue
        rows.append({
            "youtubeId": video_id,
            "title": title[:140],
            "channelTitle": (channel or "YouTube")[:80],
            "duration": duration,
            "views": parse_views(text_of(node.get("viewCountText")) or text_of(node.get("shortViewCountText"))),
        })
    return rows


def harvest_videos() -> list[dict]:
    seen: set[str] = set()
    videos: list[dict] = []
    for query in VIDEO_QUERIES:
        try:
            rows = youtube_search(query)
        except Exception as error:
            print("yt fail", query, type(error).__name__)
            continue
        added = 0
        for row in rows:
            if row["youtubeId"] in seen:
                continue
            seen.add(row["youtubeId"])
            videos.append(row)
            added += 1
        print("videos", len(videos), "+", added, query[:32])
        time.sleep(0.35)
    return videos


def build_catalog(albums: list[dict], videos: list[dict]) -> dict:
    artists: dict[str, str] = {}
    songs = []
    album_rows = []
    by_genre: dict[str, list[str]] = {}
    song_index = 1
    for album_index, album in enumerate(albums):
        artist_id = "ja-" + slugify(album["creator"])
        artists.setdefault(artist_id, album["creator"])
        song_ids = []
        for name, length, track_title in album["tracks"]:
            song_id = f"j{song_index}"
            song_index += 1
            song_ids.append(song_id)
            songs.append({
                "id": song_id,
                "title": track_title,
                "artistIds": [artist_id],
                "duration": length,
                "popularity": max(album["downloads"], 100),
                "thumb": f"https://archive.org/services/img/{album['identifier']}",
                "audio": f"https://archive.org/download/{album['identifier']}/{quote_file(name)}",
            })
            by_genre.setdefault(album["genre"], []).append(song_id)
        album_rows.append({
            "id": "ja-" + slugify(album["identifier"].removeprefix("jamendo-"))[:48],
            "title": re.sub(r"\s+", " ", album["title"])[:140],
            "albumType": "Album" if len(song_ids) > 3 else "Single" if len(song_ids) == 1 else "EP",
            "artistIds": [artist_id],
            "songIds": song_ids,
            "releaseDate": album["date"],
            "popularity": max(album["downloads"], 100),
            "explore": album_index < 80 or album["genre"] == "vietnam",
            "newRelease": album_index < 18,
            "thumb": f"https://archive.org/services/img/{album['identifier']}",
            "license": album["license"],
        })
    # Album ids can collide after slugify. Disambiguate.
    used_album_ids: set[str] = set()
    for row in album_rows:
        base = row["id"]
        if base not in used_album_ids:
            used_album_ids.add(base)
            continue
        suffix = 2
        while f"{base}-{suffix}" in used_album_ids:
            suffix += 1
        row["id"] = f"{base}-{suffix}"
        used_album_ids.add(row["id"])

    playlists = []
    labels = {
        "vietnam": ("Nhạc Việt", "VN"),
        "jazz": ("Jazz", None),
        "ambient": ("Ambient", None),
        "electronic": ("Electronic", None),
        "hiphop": ("Hip-hop", None),
        "rock": ("Rock", None),
        "folk": ("Acoustic & folk", None),
        "classical": ("Piano & classical", None),
        "pop": ("Pop", None),
        "other": ("Indie", None),
    }
    cc = "Phát từ Internet Archive (Jamendo/netlabel). Giấy phép Creative Commons, ghi công nghệ sĩ, không dùng thương mại."
    for genre, song_ids in by_genre.items():
        if len(song_ids) < 4:
            continue
        label, country = labels.get(genre, (genre, None))
        sample = song_ids[:36]
        thumb = next(song["thumb"] for song in songs if song["id"] == sample[0])
        artist_ids = []
        for song_id in sample[:6]:
            artist_id = next(song["artistIds"][0] for song in songs if song["id"] == song_id)
            if artist_id not in artist_ids:
                artist_ids.append(artist_id)
        playlists.append({
            "id": f"bulk-{genre}",
            "title": label,
            "description": cc,
            "country": country,
            "popularity": 5000 + len(song_ids),
            "artistIds": artist_ids,
            "songIds": sample,
            "thumb": thumb,
        })

    video_rows = []
    for index, video in enumerate(videos, start=1):
        video_rows.append({
            "id": f"vy{index}",
            "title": video["title"],
            "youtubeId": video["youtubeId"],
            "channelTitle": video["channelTitle"],
            "duration": video["duration"],
            "views": video["views"] or max(1_000_000 - index * 1000, 1000),
            "explore": index <= 80,
            "thumb": f"https://i.ytimg.com/vi/{video['youtubeId']}/hqdefault.jpg",
        })
    return {
        "artists": [{"id": artist_id, "name": name} for artist_id, name in artists.items()],
        "songs": songs,
        "albums": album_rows,
        "playlists": playlists,
        "videos": video_rows,
    }


def main() -> None:
    albums = harvest_audio()
    videos = harvest_videos()
    catalog = build_catalog(albums, videos)
    payload = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    text = (
        "// Generated by scripts/harvest-cc-catalog.py. Audio is streamed from Internet Archive.\n"
        "// Videos are YouTube embeds. Do not edit by hand.\n"
        f"export const bulkCatalog = {payload};\n"
    )
    with open(OUT, "w", encoding="utf-8") as handle:
        handle.write(text)
    print(
        "wrote",
        OUT,
        "artists", len(catalog["artists"]),
        "songs", len(catalog["songs"]),
        "albums", len(catalog["albums"]),
        "playlists", len(catalog["playlists"]),
        "videos", len(catalog["videos"]),
    )


if __name__ == "__main__":
    main()
