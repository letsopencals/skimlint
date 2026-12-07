def merge_tags(notes, aliases):
    result = {}
    for note in notes:
        for tag in note.tags:
            if tag in aliases:
                if aliases[tag] in result:
                    if note.id not in result[aliases[tag]]:
                        result[aliases[tag]].append(note.id)
                else:
                    result[aliases[tag]] = [note.id]
            else:
                if tag in result:
                    if note.id not in result[tag]:
                        result[tag].append(note.id)
                else:
                    result[tag] = [note.id]
    return result
