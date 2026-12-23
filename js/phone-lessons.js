// The lessons as a phone tells them: shorter, because they're read from arm's length, and pointing to where a phone puts each
// button. Anything not listed here keeps the page's own words.
import { phone } from "./phone.js";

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
    harmony: { text: "Play with one hand, raise the other. Higher adds more notes." },
    echo: { title: "Open and close it", text: "Your other hand: open for echo, closed for dry. Three times." },
    pattern: { text: "Hold the pinch for a running pattern. Do it twice." },
    loop: { title: "Record a loop", text: "Close your other hand while you play. Open it to hear it repeat." },
    tap: { text: "Drop your fingertips like pressing a key. Slow is soft, quick is loud. Two of each." },
    octave: { title: "Pinch and drag", text: "Pinch with your other hand. Drag up for higher notes, down for lower. Three times." },
    clear: { text: "Hold both closed for a second to clear everything." },
    feel: { button: "feel", name: "Notes", text: "Step jumps, Slide glides, Free has no steps. Hear all three." },
  },
  strings: {
    point: { text: "Your index finger is the pick. The dot shows where it is." },
    strum: { text: "Run your finger down through a box. Three times." },
    updown: { text: "Down, then up, without stopping. Six strokes." },
    loud: { title: "One soft, one loud", text: "Drift through slowly, then whip through." },
    sets: { button: "next", name: "◀ or ▶", text: "◀ and ▶ change all the chords. Do it twice." },
    sound: { button: "sound", name: "the sound", title: "Change the sound", text: "Then pinch a new one, and strum it." },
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
    beat: { button: "groove", name: "Beat", title: "Play along", text: "Pinch it again for the next beat. Try two." },
    kits: { button: "next", name: "◀ or ▶", text: "◀ and ▶ swap the whole kit. Do it twice." },
    edit: { button: "mode", name: "Edit kit", text: "Now your hands move drums instead of playing them." },
    move: { text: "Pinch the middle of a drum, carry it, let go. Do two." },
    size: { text: "Out for bigger and deeper, in for smaller. Do two." },
    done: { button: "mode", name: "Done editing", text: "That takes you back to playing." },
  },
};
export function forPhone(page, lessons, aims, pinchSays) {
  const words = WORDS[page] || {}; phone.wants = Object.fromEntries(Object.entries(words).filter(([, w]) => w.button).map(([id, w]) => [id, w.button]));      // these buttons light up
  return lessons.map(l => {
    const { button, name, ...w } = words[l.id] || {}, o = { ...l, ...w }; if (!button) return o;
    const inBar = () => phone.shown.has(button), first = () => inBar() ? `Pinch ${name}` : `Pinch Menu, then ${name}`;
    if (!w.title) Object.defineProperty(o, "title", { get: first }); else o.text = `Pinch ${name}, at the top. ${w.text}`;
    if (w.title && !inBar()) Object.defineProperty(o, "text", { get: () => `${first()}. ${w.text}` });
    if (l.id !== "sound" || page !== "strings") o.says = () => {
      const h = aims().find(h => h.pinched) || aims()[0]; if (!h) return "Show me your hand."; if (l.id === "feel" && !phone.more && h.aim.y > .25) return l.says();
      return phone.more || inBar() ? h.aim.y > (phone.more ? 2 : .25) ? `Reach up to ${name}.` : pinchSays(h, "Let go.") : h.aim.y > .25 ? "Reach up to Menu." : pinchSays(h, "Let go.");
    };
    return o;
  });
}
