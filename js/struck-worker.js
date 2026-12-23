// Works out piano and dulcimer notes away from the page, so the picture never stutters while they're made.
import * as notes from "./struck-notes.js";
onmessage = ({ data: { id, kind, sr, hz } }) => { const ch = notes[kind](sr, hz); postMessage({ id, ch }, ch.map(c => c.buffer)); };
