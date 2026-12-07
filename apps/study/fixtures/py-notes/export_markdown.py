def export_markdown(notebook, out_dir):
    out_dir.mkdir(parents=True, exist_ok=True)
    written = []

    for note in sorted(notebook.notes, key=lambda n: n.created):
        name = f"{note.created:%Y-%m-%d}-{slugify(note.title)}.md"
        body = render_front_matter(note) + "\n" + note.body.rstrip() + "\n"
        (out_dir / name).write_text(body, encoding="utf-8")
        written.append(name)

    index = "\n".join(f"- [{name[11:-3]}]({name})" for name in written)
    (out_dir / "index.md").write_text(f"# {notebook.title}\n\n{index}\n", encoding="utf-8")
    return written
