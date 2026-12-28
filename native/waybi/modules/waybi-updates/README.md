# waybi-updates

Asks Google Play whether it has an update for this phone, with Play's in-app updates library (read only: it never
downloads or shows Play's sheet). The version gate uses it for `androidPlayVersion`, which a release on a Play track
with a review writes at once: the phone is asked to update to that version only once Play says it can install it, so
nobody is locked out while Google reviews the release (#1935). Android only.
