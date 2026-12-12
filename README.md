# Evil Gary: Recorder Showdown

A browser game: you're a cat, and the only way to beat **Evil Gary** (a villainous,
recorder-playing cat in a top hat) is to play the right notes on your own instrument.

Live target: https://evil-gary.lentil.red

## How it plays
- Each action has a card showing the note on a treble staff (plus a recorder fingering chart).
  Play that note into your mic to do the action.
  - **Easy** – B ⚔️ attack, A ⬆️ move up, G ⬇️ move down (the classic first recorder notes)
  - **Medium** – adds C 🛡️ shield and D 💚 purr/heal (also revives napping teammates in your lane)
  - **Hard** – adds E 💥 power meow and F 🔧 retune
- Evil Gary fights back on his recorder: sour notes fly down the lanes (dodge them or shoot them down),
  a **shriek** you must shield against (medium+), and on hard he plays a melody that **scrambles**
  which note does what. Play F to retune everyone.
- Pitch detection only cares about the note name, so any octave and almost any instrument works
  (recorder, flute, violin, voice, piano…). Settings handle B♭, E♭ and F transposing instruments.
- No instrument? Type the note letter (A–G) or tap the cards.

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
| `api.php` | Multiplayer relay (PHP 7.4+, no database) |
| `data/` | Room files (blocked from the web by `data/.htaccess`; must be writable by PHP) |

## Deploying to Hostinger
Upload everything to the `public_html` of the `evil-gary.lentil.red` subdomain (or use Git deploy),
make sure `data/` is writable, and enable SSL: browsers only allow microphone access over HTTPS.

Local testing: `php -S localhost:8000` and open http://localhost:8000.

### Current deployment
The subdomain's document root holds an `.htaccess` that rewrites every request into `app/`, which is a
Git checkout of this branch (Hostinger "Deploy website Git repository", directory `app`). Redeploying
just pulls the branch again. Requests for `.git` are blocked with a 403.
