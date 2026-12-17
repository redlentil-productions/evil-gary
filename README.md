# Evil Gary: Recorder Showdown

A browser game: you're a cat, and the only way to beat **Evil Gary** (a villainous,
recorder-playing cat in a top hat) is to play the right notes on your own instrument.

Live target: https://evilgary.lentil.red

## How it plays
- The stage is a giant **treble staff**. Every line and space is a row: E (bottom line), F, G, A, B, C, D (4th line).
- **Play a note to move** your cat to that line or space (sitting on E and playing A glides you up to A).
- **Play the note you're sitting on to fire** a note along that row. You can't fire until your cat arrives.
- **Hold the note** (~1.2 s) to charge a **Power Meow**.
- Evil Gary sits on a row too (marked 🎯). To hit him, play his note to get on his row, then play it again to fire.
- He fights back with his recorder: sour notes fly along rows (move away or shoot them down), chords hit two rows,
  and (medium+) a **glissando wall** covers every row but one. The banner tells you which note to play to reach safety.
- 🐟 Fish appear on random rows: play that note to grab +20 HP. A napping teammate wakes up if you sit on their row.
- Difficulty sets how much of the staff is in play: **Easy** G A B · **Medium** G–D · **Hard** E–D.
- Under the stage is a strip of **piano keyboard** (E to D). Each white key is a row and says what playing it does right now;
  keys not in play at this difficulty are greyed out. On the Practice Notes page each key also shows the note on the staff
  (plus recorder fingering) and lights up once you've played it.
- Pitch detection only cares about the note name, so any octave and almost any instrument works
  (recorder, flute, violin, voice, piano…). Pick your exact instrument in Settings (24 choices); it handles
  B♭, E♭ and F transposition, and your cat is drawn holding that instrument (other players see it too).
- No instrument? Play the on-screen piano (hold a key to charge; slide across keys to play each in turn) or type the
  note letter (A–G). Either way the note sounds at your instrument's pitch, and the mic ignores it so it can't double up.
  Black keys sound their note but don't move you, like a sharp on any instrument.

## Multiplayer (2–8 players)
- **Co-op**: everyone vs Evil Gary (he gets more HP and attacks faster with more cats).
- **Cat Fight**: Team Tabby vs Team Tuxedo, while Evil Gary heckles both sides from the balcony.

Create a room, share the link (`?room=ABCD`), and the host presses Start. The host's browser runs
the game; others send their notes through `api.php`, which stores rooms as small JSON files in
`data/`. If the host leaves, another player takes over automatically.

## Files
| File | Purpose |
| --- | --- |
| `index.html`, `style.css`, `game.js` | The whole game (single player works without PHP) |
| `index.php` | Serves `index.html` with cache-busting hashes on the script and stylesheet links |
| `api.php` | Multiplayer relay (PHP 7.4+, no database) |
| `data/` | Room files (blocked from the web by `data/.htaccess`; must be writable by PHP) |

## Deploying to Hostinger
Upload everything to the `public_html` of the `evilgary.lentil.red` subdomain (or use Git deploy),
make sure `data/` is writable, and enable SSL: browsers only allow microphone access over HTTPS.

Cache busting is automatic: the page is served by `index.php`, which adds `?v=<hash of the file>` to the
`game.js` and `style.css` links, so each deploy gets new URLs that no browser or CDN has cached, and the page
itself is sent with `Cache-Control: no-store`. No version number to bump.

Local testing: `php -S localhost:8000` and open http://localhost:8000.

### Current deployment
The subdomain's document root holds an `.htaccess` that rewrites every request into `main/`, which is a
Git checkout of the `main` branch (Hostinger "Deploy website Git repository", directory `main`). Redeploying
just pulls the branch again. Requests for `.git` are blocked with a 403.
That folder is also reachable as `https://lentil.red/apps/evil-gary/`, where multiplayer can't work, so the same
`.htaccess` sends every request on any other host (including the old `evil-gary.lentil.red` subdomain, which
is kept on the same folder for old links) to `https://evilgary.lentil.red/` with a 301 (path and `?room=` kept):

```apache
RewriteCond %{HTTP_HOST} !^evilgary\.lentil\.red$ [NC]
RewriteRule ^(?:main/)?(.*)$ https://evilgary.lentil.red/$1 [R=301,L]
``` An older checkout in `app/`
is no longer served.
