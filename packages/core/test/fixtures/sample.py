"""Module docstring
spanning lines."""


class Playlist:
    def __init__(self, tracks):
        self.tracks = tracks

    def duration(self):
        # add up track lengths
        secs = 0
        for t in self.tracks:
            secs += t.seconds
        return secs


def blend(a, b):
    mid = (a + b) / 2
    out = round(mid, 1)
    return out
