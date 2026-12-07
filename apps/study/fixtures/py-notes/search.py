def search(notes, query, limit=20):
    terms = [t for t in re.split(r"\W+", query.lower()) if t]; scored = []
    for n in notes:
        title, body = n.title.lower(), n.body.lower(); s = sum(3 * title.count(t) + body.count(t) for t in terms)
        if s and all(t in title or t in body for t in terms): scored.append((s + (5 if query.lower() in title else 0) - (0.1 * (date.today() - n.updated.date()).days / 30), n))
    scored.sort(key=lambda p: (-p[0], p[1].title)); return [n for _, n in scored[:limit]]
