# Air Instruments

Three instruments you play in the air with your hands and a webcam, right in the browser.

**[Play it here](https://nosrednub.com/air-instruments/)**

- **[Play the Air](https://nosrednub.com/air-instruments/)**: raise an open hand to play, higher for higher notes. Close it to stop the sound. Twist for vibrato, pinch to leave a note ringing, and add your other hand for harmonies and patterns.
- **[Play the Strings](https://nosrednub.com/air-instruments/strings.html)**: sweep your index finger through guitar chords. Switch to Edit to stretch, move or make strings; longer is lower.
- **[Play the Drums](https://nosrednub.com/air-instruments/drums.html)**: hold a hand over a drum and flick down.

No camera? The mouse works on all three, and the drums have keys.

## Tips

- Light your hands. In a dim room webcams drop frames, and every instrument feels slower.
- Use wired or built-in speakers. Bluetooth adds a long delay.
- Press F for full screen.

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
| `js/guide.js` | The start screen and the hands-on guide |
| `js/session.js` | Start and stop, latency readout, full screen, and the hand-position recorder |
| `js/string-worklet.js` | Physical model of a plucked string, running on the audio thread |
| `js/drum-kit.js`, `js/stroke.js` | Synthesized drums and grooves, and drum-stroke detection |
| `js/air-synth.js` | The Play the Air instruments, harmonies and backing chords |
| `css/app.css` | All colours and layout |
