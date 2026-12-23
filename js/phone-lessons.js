// The lessons as a phone tells them: shorter, because they're read from arm's length, and pointing to where a phone puts each
// button. Anything not listed here keeps the page's own words.
import { phone } from "./phone.js";
import { BAR } from "./ui.js";

const WORDS = {
  air: {
    play: { text: "Palm to the camera. Hold it there and listen." },
    pitch: { text: "The ring is where you play. Each line is a note. Visit six." },
    silence: { text: "A fist is silence. Close and open, three times." },
    tone: { text: "Left is mellow, right is bright. Cross over three times." },
    vibrato: { text: "Turn your hand edge-on and back. Three times." },
    plant: { title: "Pinch and hold", text: "Hold until the circle closes. The note stays. Plant two." },
    drag: { title: "Move a planted note", text: "Pinch a glowing note, carry it, let go. Do two." },
    remove: { text: "Pinch a glowing note and keep still. Remove two." },
    interval: { text: "Your other hand plays its own note. The gap between your hands is the interval. Find three." },
    pattern: { text: "Hold the pinch for a running pattern. Do it twice." },
    loop: { title: "Record a loop", text: "Close your other hand while you play. Open it to hear it repeat." },
    tap: { text: "Drop your fingertips like pressing a key. Slow is soft, quick is loud. Two of each." },
    octave: { title: "Pinch and drag", text: "Pinch with your other hand. Drag up for higher notes, down for lower. Three times." },
    clear: { text: "Hold both closed for a second to clear everything." },
    quick: { button: "sound", name: "Sound", title: "Change things as you play", text: "Slide down to a choice and let go. Make three changes." },
    feel: { button: "feel", name: "Notes", text: "Step jumps, Slide glides, Free has no steps. Play a little of each." },
  },
  strings: {
    point: { text: "Your index finger is the pick. The dot shows where it is." },
    strum: { text: "Run your finger down through a box. Three times." },
    updown: { text: "Down, then up, without stopping. Six strokes." },
    loud: { title: "One soft, one loud", text: "Drift through slowly, then whip through." },
    sets: { button: "sets", name: "Chords", text: "Slide down to a new set and let go. Do it twice." },
    sound: { button: "sound", name: "Sound", text: "Slide down to a new one and let go. Then strum it." },
    edit: { button: "mode", name: "Edit strings", text: "Now your hands move strings instead of playing them.", tip: "" },
    stretch: { text: "Pinch the dot at a string's end, pull, let go. Do two." },
    move: { title: "Move a string", text: "Pinch its middle, or a chord's name, and carry it. Do two." },
    make: { title: "Pull a new string", text: "Pinch both hands in an empty spot and pull apart." },
    delete: { title: "Drop one in the bin", text: "Carry a string down to the red box and let go." },
    done: { button: "mode", name: "Done editing", text: "That takes you back to playing." },
  },
  drums: {
    aim: { text: "The one you're aiming at lights up. Visit four." },
    hit: { text: "From the wrist, like tapping a table. Four times." },
    loud: { title: "One soft, one hard", text: "Small is quiet. Big and fast is loud." },
    hands: { text: "Bring in your other hand and take turns. Six hits." },
    roll: { text: "Both hands, quick little flicks. Eight in three seconds." },
    beat: { button: "groove", name: "Beat", text: "Slide down to a beat, let go, and play along. Try two." },
    kits: { button: "kits", name: "Kit", text: "Slide down to a new kit and let go. Do it twice." },
    edit: { button: "mode", name: "Edit kit", text: "Now your hands move drums instead of playing them." },
    move: { text: "Pinch the middle of a drum, carry it, let go. Do two." },
    size: { text: "Out for bigger and deeper, in for smaller. Do two." },
    done: { button: "mode", name: "Done editing", text: "That takes you back to playing." },
  },
  conductor: {
    beat: { text: "Drop your hand and let it bounce. They play one beat each time you land. Give it eight." },
    speed: { title: "Speed up, slow down", text: "They follow you. Go much faster, then much slower." },
    size: { text: "With one hand, small beats are soft and big ones are loud. Try both." },
    wait: { text: "Hold still, and the note hangs until your next beat. Twice." },
    shape: { title: "Raise your other hand", text: "Keep beating. Higher is louder, lower is softer. Do both twice." },
    cut: { text: "A fist stops them. Your next beat brings them back. Twice." },
    section: { text: "They're along the top. Pinch to bring one in or send it out. Three times." },
    balance: { title: "Pinch one and drag", text: "Up is louder, down is softer. Do two." },
    piece: { button: "piece", name: "Piece", text: "Slide down to a new one and let go. Try two." },
  },
  control: {
    height: { title: "Raise and lower it", text: "Go right to the top and back to the bottom, twice." },
    both: { text: "Each hand has its own values. Keep both moving." },
    freeze: { text: "While you pinch, that hand's values stay put. Twice." },
    stretch: { text: "Pull your hands apart, then together. Three times. Tilting them is a second value." },
    throw: { text: "Pinch to catch it, swing, and let go. Throw it twice." },
    assign: { text: "The cards along the bottom show what each move drives. Pinch one, then something new." },
    layouts: { button: "pick", name: "Layout", text: "Slide down to another and let go. Visit three." },
  },
};
export function forPhone(page, lessons, aims, pinchSays) {
  const words = WORDS[page] || {}; phone.wants = Object.fromEntries(Object.entries(words).filter(([, w]) => w.button).map(([id, w]) => [id, w.button]));      // these buttons light up
  return lessons.map(l => {
    const { button, name, ...w } = words[l.id] || {}, o = { ...l, ...w }; if (!button) return o;
    const inBar = () => phone.shown.has(button), first = () => inBar() ? `Pinch ${name}` : `Pinch Menu, then ${name}`;
    if (!w.title) Object.defineProperty(o, "title", { get: first }); else o.text = `Pinch ${name}, at the top. ${w.text}`;
    if (w.title && !inBar()) Object.defineProperty(o, "text", { get: () => `${first()}. ${w.text}` });
    o.says = () => {
      const h = aims().find(h => h.pinched) || aims()[0], low = () => h.aim.y > BAR + .12; if (!h) return "Show me your hand.";
      if (performance.now() - (phone.menuAt || -1e9) < 60) return h.pinched ? "Slide to one, then let go." : "Pinch the one you want.";       // its choices are open
      if (l.id === "feel" && !phone.more && low()) return l.says();                       // it wants to hear you play each one
      return phone.more ? pinchSays(h, "Let go.") : low() ? inBar() ? `Reach up to ${name}.` : "Reach up to Menu." : pinchSays(h, "Let go.");
    };
    return o;
  });
}
