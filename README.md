# Air

Instruments you play in the air with your hands and a webcam, right in the browser.

**[Play it here](https://nosrednub.com/air/)**

- **[Melody](https://nosrednub.com/air/)**: raise an open hand to play, higher for higher notes. Close it to stop the sound. Twist for vibrato. Pinch and hold until the circle closes to plant a note that stays; pinch it again to move it, or hold still to remove it. Raise your other hand to play a second note: the distance between your hands is the interval, from a 2nd to an octave and beyond, and its name shows between them. Close that hand to record a loop. On the Piano, tap your fingers down to strike a key; a faster tap is louder.
- **[Strings](https://nosrednub.com/air/strings.html)**: sweep your index finger through chords. Choose from steel, nylon and 12-string guitar, mandolin, banjo, sitar, harp, bass, piano or dulcimer. Switch to Edit to stretch, move or make strings; longer is lower.
- **[Drums](https://nosrednub.com/air/drums.html)**: hold a hand over a drum and flick down.
- **[Conductor](https://nosrednub.com/air/conductor.html)**: beat time and an orchestra follows. Bigger beats are louder. Your other hand shapes the loudness, brings sections in and out with a pinch, and stops everyone when it closes.
- **[Control](https://nosrednub.com/air/control.html)**: move the knobs in your music software with your hands.

Along the top are quick settings you can change while you play. Pinch one, slide down to a choice and let go, all in one move. Along the bottom are tips showing what your hands can do right now; pinch one, or click it, to practise it (in Melody, use the hand that isn't playing). You can turn the tips off in Settings.

Everything else works by hand too, including **Settings**: pinch a button to press it, and pinch a slider to drag it.

No camera? The mouse works on every page, and the drums and the orchestra have keys.

## The tutorial

The first time you start the camera, each page teaches its moves one at a time and waits until it has seen you do them. If you leave partway, it picks up where you stopped. **Tutorial** lists every lesson, with a tick on the ones you know. Practise any of them, or choose **Start over**.

## On a phone

Every page also plays on a phone, using the front camera. It was built for Safari on an iPhone first, then Chrome on Android.

1. Prop the phone up facing you, about an arm's length away. Sideways gives two hands more room; upright works too, and each way up keeps its own layout of strings and drums.
2. Tap **Start camera**, then step back and play. Your hands need to be in the picture.
3. On an iPhone, tap Share, then **Add to Home Screen**, to use the whole screen.

The bar shows what you use most. The rest is behind **Menu**, in tiles big enough to pinch from where you're standing. The screen stays on while you play. If a call or another app interrupts the sound, tap the button that appears to bring it back.

The first quick settings stay along the top. The rest are behind **Menu**, as tiles big enough to pinch from arm's length. The tips along the bottom are left out, to leave room to play.

Safari can't send MIDI, so on an iPhone the MIDI settings and the Control page are hidden. **Control** works on an Android phone, best sideways.

## Notes and scales

In Melody, **Step** jumps from note to note, **Slide** glides between them, and **Free** plays any pitch. Scales run from easy pentatonics to microtonal ones: quarter tones, Rast, Bayati, Slendro, Pelog, harmonics and 19 equal steps. The microtonal tunings are common approximations; real ones vary by region and player.

To change octave, use **Range** at the top, press the up and down arrow keys, or pinch with your other hand and drag up or down.

**Interval** at the top decides the second note. **By hand** follows your other hand. **2nd** to **Octave** adds that interval to everything you play, so one hand is enough. Intervals follow the scale, so a 3rd is major or minor depending on the note.

## Conducting

Drop your hand and let it bounce, as if tapping the air. Each landing is one beat, and the orchestra settles into your tempo. If you stop, they hold the note until your next beat; choose **Play on** if you'd rather they kept going.

The pieces are Ode to Joy, Pachelbel's Canon, Greensleeves and the Largo from the New World Symphony, all in simple arrangements worked out from the tune and its chords. Greensleeves has two beats in a bar and the others have four.

Drag the mouse up and down to beat time without a camera, or tap the space bar. Keys 1 to 8 bring sections in and out, and X stops everyone.

## Play your music software

Every page can send MIDI to Logic, Ableton Live, GarageBand or any other software that takes MIDI input. Use Chrome, Edge or Firefox; Safari doesn't support it.

1. On a Mac, open **Audio MIDI Setup**, choose Window > Show MIDI Studio, double-click **IAC Driver** and tick **Device is online**. On Windows, install a virtual MIDI port such as loopMIDI.
2. Open **Settings**, choose **Connect** under MIDI, and pick that port.
3. In your software, choose the same port as the track's input.

| Your hand | What it sends |
|---|---|
| Height | Notes, with pitch bend for slides and microtones |
| Openness | Volume (CC 11 and channel pressure) |
| Side to side | Tone (CC 74) |
| Twist | Vibrato (CC 1) |
| Drums | General MIDI drum notes on channel 10 |
| Conductor | Each section on its own channel, 1 to 8, with Expressive turned off |

**Expressive (MPE)** gives each note its own channel, so notes bend separately. Turn it off for software that follows one channel. Keep the page visible beside your software, because browsers pause pages you can't see.

### Control

**Control** sends only control changes, pitch bend or pressure, so you can play notes on a keyboard and shape them in the air. It has four layouts:

| Layout | What moves the values |
|---|---|
| Hands | Each hand's height, side, openness and twist. Pinch to hold them where they are. |
| Stretch | The distance, tilt, height and side of a band between your hands |
| Faders | Eight faders that stay where you leave them |
| Orbit | A ball you catch and throw; it keeps bouncing by itself |

Pinch a card along the bottom to choose what it drives, its range, direction and smoothing. To use MIDI learn, start it in your software, then choose **Send only this**.

## Tips

- Light your hands. In a dim room webcams drop frames, and every instrument feels slower.
- Use wired or built-in speakers. Bluetooth adds a long delay.
- Press F for full screen, M for the tutorial, and E to edit strings or drums. In Melody, P plants a note, L records a loop and C clears.

## Privacy

The camera picture is processed on your own device and is never uploaded or recorded. The page downloads Google's MediaPipe hand-tracking model from `cdn.jsdelivr.net` and `storage.googleapis.com`.

## Run it locally

```bash
python3 serve.py
```

Then open <http://localhost:8765>. Browsers only allow the camera over `https` or on `localhost`.

## How it works

Plain HTML, CSS and JavaScript. There is no build step.

| File | What it does |
|---|---|
| `js/hands.js`, `js/tracker-worker.js` | Camera, hand tracking in a background worker, and each hand's speed, openness and pinch |
| `js/guide.js` | The start screen, the lessons that watch for each move, and the tutorial list |
| `js/session.js` | Start and stop, latency readout, full screen, and the hand-position recorder |
| `js/string-worklet.js` | Physical model of a plucked string, running on the audio thread |
| `js/bowed-worklet.js` | Physical model of a bowed string, for the cello, violin and string section |
| `js/piano.js`, `js/struck-notes.js`, `js/struck-worker.js` | Synthesized piano and dulcimer notes, prepared in the background |
| `js/midi.js` | Sends what you play to music software |
| `js/control.js` | The Control page: layouts, what each value drives, and smoothing |
| `js/palette.js` | Quick settings along the top, and the tips along the bottom |
| `js/conductor.js`, `js/beat.js` | The Conductor page, and following the beat of a hand |
| `js/orchestra.js` | The pieces, their arrangements, and the eight sections |
| `js/sheet.js` | Settings and other panels that hands can operate |
| `js/phone.js`, `css/phone.css` | Everything that's only for phones: the full-screen view, camera and sound recovery, and keeping the screen on |
| `js/phone-lessons.js` | Shorter lesson words for phones |
| `site.webmanifest`, `icons/` | What Add to Home Screen uses |
| `js/drum-kit.js`, `js/stroke.js` | Synthesized drums and grooves, and drum-stroke detection |
| `js/air-synth.js` | The Melody instruments, harmonies, planted notes, loops and backing chords |
| `css/app.css` | All colours and layout |
