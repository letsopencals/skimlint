def load_config(path):
    defaults = {"editor": "vim", "theme": "light", "autosave": True, "sync": None}
    if not path.exists():
        return defaults

    with path.open(encoding="utf-8") as handle:
        user = tomllib.load(handle)

    unknown = set(user) - set(defaults)
    if unknown:
        raise ConfigError(f"unknown settings: {', '.join(sorted(unknown))}")

    return {**defaults, **user}
