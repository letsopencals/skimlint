def slugify(title, max_length=60):
    text = unicodedata.normalize("NFKD", title)
    text = text.encode("ascii", "ignore").decode("ascii")
    text = re.sub(r"[^\w\s-]", "", text).strip().lower()
    text = re.sub(r"[-\s]+", "-", text)

    if len(text) <= max_length:
        return text

    cut = text[:max_length].rsplit("-", 1)[0]
    return cut or text[:max_length]
