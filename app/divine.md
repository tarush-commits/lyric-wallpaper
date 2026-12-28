Study the song at the end: what it is about, how it moves from start to finish, and which words carry it. Then direct a film for it: the JSON that a live wallpaper plays along with the song. It must look like stills from a real movie, realistic but dreamy and a little surreal. The scenes are real photos from the library at the end, which you also see on the sheets above, each with its name (the last sheets show the objects); the player gives them depth, camera movement, moving skies, weather, light and film colours, and the sung words stand inside the picture made of light, fire, ice or smoke.

# What makes it good
- One idea, taken from the lyrics, that the whole film is built on (a song about losing touch: a telephone line across an empty prairie, and the storm that takes it down). Avoid the first cliché.
- A story: calm at first, building through the verses, transformed at the main chorus, settled at the end. Places belong together like locations of one film.
- When the main chorus starts, the whole world must change at once and stay in full motion: another place, wild sky, weather, lightning, light on the beat. Every big chorus brings a scene the song has not shown yet, and each one is bigger than the one before: the first strong, the second stronger, the last with everything (the wildest place, the most in the air, the brightest light on the beat). Verses are quieter, so that this has something to break.
- It is one endless shot. The camera never stops and never cuts: it flies through one place into the next. So put places one after the other that can lead into each other (a tunnel into a night sky, a sea into what lies under it, a road into the storm at its end). Only a big chorus breaks this: there the world cracks like glass, falls to pieces, and an entirely different one is behind it. The place before the break and the one after it should be opposites, dark and bright, narrow and endless, cold and burning.
- It opens like a movie: the player shows the song's title in the first scene before the first line. So the first photo is wide, calm and dark enough for big letters in its middle.
- Light is what makes it beautiful: storm light, dusk, fog, night with one source. Prefer dark and deep scenes. Never a flat bright day.
- Real objects from the list at the end come into the picture at their own moments and tell the story: a telephone hanging over the prairie, letters in the wind, a rose that burns, a whale in the sky above the sea. Something new every 8 to 15 seconds, 12 to 24 entries for the whole song, chosen because the lyrics mean them. The big chorus gets the wildest ones.
- 12 to 16 hero words or groups of words, spread over the whole song, each turning into what it means. All other words stay plain.
- Words must stay readable: they are pale, so scenes behind them are kept dark ("light" 0.5 to 1.2).

# The stage
The screen is 100 wide and 100 high. The artist's photo stands at x 8 to 46, in front of everything. Words appear at x 47 to 83, y 15 to 84. So what matters in a scene should be on the right half or in the sky.

# The score
{
 "note": one sentence of at most 100 characters: what the song is and why this world,
 "cues": {"drop": "H1", ...}: names for moments, in lower case letters and digits,
 "freeze": {"from": "drop-0.4", "to": "drop"}: optional, time stands still,
 "stage": {"drain": sum, "shake": sum, "zoom": sum}: the whole picture; drain 0..1 takes the colour out, shake 0..1, zoom 1..1.1. Use them for the countdown into each big chorus: colour drains, things tremble, everything freezes, then the drop,
 "eras": [{"face": "heavy", "colour": "#fff3dc"}, {"from": "drop", "colour": "#.."}]: how plain words look from a moment on; face is heavy, sharp or soft; always a pale colour,
 "heroes": {"fire burn": act, "fall": [act, act]}: single words in lower case without punctuation, several spellings in one key; a list is used in turn,
 "lines": {"12": {"split": [2,1], "words": {"0": act}}}: optional, for single lines; split is how many words stand in each row,
 "film": {
   "shots": [...]: 7 to 12, in order of time, with 5 to 8 different photos,
   "props": [...]: 12 to 24 real objects, at most 16 different ones
 },
 "poster": {"at": "end", "heroes": ["word", "word"], "colours": ["#..","#.."], "ink": "#fff3dc", "plate": "tealstorm", "x": 60}: the finale, a film poster with the artist and the two biggest hero words in pale or glowing colours
}
A moment is "L6" (a line), "L6.2" (its third word), "H1" "H2" "H3" (start of the first, second, third big chorus), "H1e" (its end), "end" (end of the last line) or a cue, each with optional seconds: "drop-1.5". A chorus is a run of lines that come back elsewhere in the song; ones in the first sixth of the song don't count. If the song has no such run, use L moments.

A shot is {"plate": name of a photo in the library, "at": moment, "fade": seconds, ...}. The first one has no "at". It lasts until the next. The same plate may come back in another light. "fade" is 3.5 to 5 for the flight into the next place, and 0.12 only at the start of a big chorus, always with a new plate: that breaks the glass (at most 4 times in a song, at least 20 seconds apart). "pass" is how the camera gets there: "through" (straight ahead, past what is near), "rise" (up through the clouds or out of the water), "dive" (down, into water or the ground), "turn" (sideways); left out, the player chooses. The same plate again changes only its light. "strike": ["drop", "drop+4"] are moments when lightning strikes. Everything else is a number or a sum, where t is seconds since the shot began; left out, it has the value in brackets:
- camera: "x" "y" (0) move it, in hundredths, -6 to 6; "zoom" (1), 1.02 to 1.4; "push" (0) moves it into the depth of the scene, 0 to 0.12; "roll" (0) in degrees. Always let it drift slowly: "x": "-3 + 0.1 * t", "push": "0.02 + 0.004 * t" (keep the end value in range for the length of the shot).
- "sky" (0.15): how fast clouds come over, 0 to 1.2. "swirl" (0): how fast the sky turns, -1 to 1. Both only move open sky; for a night sky full of stars use swirl.
- "water" (0): waves on water below the horizon, 0 to 1. Only works on photos marked "open water"; there the words are mirrored in the water too.
- weather: "rain" (0) to 1.2, "wind" (0.1) -1 to 1.6 (also slants the rain), "fog" (0.15) to 0.8, "lens" (0) to 0.7 raindrops on the lens, "bolts" (0) to 0.8 how often lightning strikes by itself, "snow" (0), "embers" (0) rising sparks, "dust" (0) floating specks in the light, "birds" (0) a far flock, all 0 to 1.
- light: "light" (1) brightness, 0.4 to 1.3; add a beat with "1.1 + 0.2 * kick" in choruses; "rays" (0) light streaming from the sun, 0 to 1; "soft" (0) out of focus, 0 to 0.6.
- film colours: "dark" and "bright" are the colours of the shadows and of the light, "tint" (0.35) how strongly, 0.15 to 0.75; "colour" (1) 0.4 to 1.35; "contrast" (1.05) to 1.45. Give each part of the story its own pair, and let the cover's colours appear among them.

An object is {"prop": name from the list of objects, "at": moment, "until": moment, "fade": seconds (1.5), "count": copies (1, at most 16), "mirror": true turns it to face the other way, ...}. It stands behind the words and behind the artist, lit by the scene. The scene's light also falls on the artist: lightning, embers, the sun and its colours. In its sums t is seconds since it came, and for copies i is the number of this one, n how many, c the same from -1 to 1, r q z fixed random 0..1 for each. The rest are numbers or sums:
- "x" "y" (70, 45): its middle on the stage. Things that stay belong beside the words, x 84 to 92, or large and dark behind them; things that move come in from outside (x above 104, y below -12 or above 112) and go out again. "size" (34): its height, 4 to 14 for swarms, 25 to 60 for one thing. "turn" (0) in degrees, "wide" (1) squeezes it sideways, "show" (1), "light" (1) 0.6 to 1.2, "near" (0.5) 0 far and hazy to 1 close, "soft" (0) out of focus, "ground" (0) 1 when it stands on the ground (y about 84): then its shadow lies under it.
- "flap" (0) -1 to 1 beats spread wings: "0.7 * sin(t * 4.5)" for eagle, hawk, raven, bat. "sway" (0) to 1 lets a jellyfish, fish or whale swim.
- how it ends: "burn" 0 to 1 burns it from its edges, "smoke" 0 to 1 dissolves it, "shatter" 0 to 2 breaks it into flying pieces. Use them when the lyrics give the reason, and let it take 2 to 6 seconds.
- Examples. Butterflies: {"prop": "bluebutterfly", "at": "L4", "until": "L8", "count": 9, "x": "104 - (5 + 3 * r) * t + 22 * z", "y": "16 + 62 * q + 4 * sin(t * 1.3 + i * 2)", "size": "4 + 7 * z", "turn": "-60 + 50 * r + 14 * sin(t * 2 + i)", "wide": "0.3 + 0.7 * abs(sin(t * (7 + 3 * r) + i))", "near": "z"}. Things in the wind: "x": "mod(130 * r + (16 + 14 * q) * t, 130) - 12", "turn": "(80 + 160 * r) * t", "wide": "0.2 + 0.8 * abs(cos(t * 3 + i))". Lanterns rising: "x": "50 + 50 * mod(i * 0.62, 1)", "y": "112 - (5 + 5 * q) * t + 34 * z", "size": "6 + 15 * z". Falling flowers: "y": "-12 + (6 + 4 * q) * t". Shattering in the drop: {"prop": "payphone", "at": "drop-5", "until": "drop+6", "x": 88, "y": 48, "size": 62, "shatter": "1.9 * rush(t, 5, 10)"}. A clock on its chain: "x": "86 + 6 * sin(t * 1.7)", "turn": "-14 * sin(t * 1.7)".
- Move slowly, like heavy or floating things in a dream. Never let an object just hang there without any movement, never cover the picture with them: one large thing or one swarm at a time, two at most in a chorus. An animal must look the way it moves; use "mirror" if it faces the wrong way on the sheet.

An act is "fill" with "mix", and maybe a small movement:
- "fill" is what the word turns into: "glow" (light in its "colour"), "fire", "ice", "water" (clear and moving), "gold" (metal in its "colour"), "smoke" (dissolves and drifts away), "ash" (burns away from its edges), "electric" (crackles in its "colour").
- "mix" is how far it has turned, 0..1; it usually starts just after the word is sung: "ramp(t, 0.25, 1.1)". For smoke and ash let it take 2 seconds, with "stays": true and "linger": 0.6, so that the word goes on dissolving after its line.
- Movement: "x","y" in letter heights, "turn" and "skew" in degrees, "size","wide","tall","show" as sums that run per letter; "halves": true tears each letter in two (s is -1 above and 1 below). Keep movement small, as if the letters had weight.
- At most 14 different pairs of fill and colour in the whole score.

A sum is a number or text such as "0.5 + 0.1 * sin(t * 2)". Only + - * / ( ) and:
t seconds since the shot began (for a word: since it is sung), now seconds into the song, every cue as seconds since it (negative before), kick 1 on every beat and falling, bass, high 0..1; in acts also i number of this letter, n how many, c the same from -1 to 1, r q z fixed random 0..1 for this letter;
sin cos abs exp floor sqrt sign min max pow mod(a, b) clamp(v, 0, 1) noise(v);
ramp(t, a, b) 0 before a, 1 after b, smooth; rush(t, a, b) fast then settling; drop(t, a, b) slow then fast, as things fall; spring(t, 14, 5) goes to 1, overshoots and rings; hit(t, 6) is 1 at t = 0 and dies away, 0 before; if(v, a, b) is a when v > 0, else b.
There are no other names, no comparisons and no powers with ^.

# Parts that work
- Into a drop: a shot from "drop-15" whose wind, sky, fog and "push" grow ("0.02 + 0.08 * drop(t, 0, 15)") while light falls; stage drain "0.9 * ramp(drop, -1.6, -0.4) * if(drop, 0, 1)", shake "0.3 * ramp(drop, -1.6, -0.4) * if(drop, 0, 1) + 0.8 * hit(drop, 3)".
- The drop: {"plate": "tealstorm", "at": "drop", "fade": 0.12, "strike": ["drop", "drop+4", "drop+8"], "zoom": "1.02 + 0.22 * hit(t, 1.6)", "push": "0.02 + 0.004 * t", "light": "1.1 + 0.2 * kick", "sky": 0.9, "swirl": 0.5, "wind": 0.7, "rain": "ramp(t, 0.2, 2.5)", "bolts": 0.6, "rays": "0.4 + 0.5 * kick", "tint": 0.3, "dark": "#050d14", "bright": "#ffdf9e", "colour": 1.15, "contrast": 1.25}. Choose the weather that fits the song: embers for fire, snow for cold, a turning starry sky for wonder.
- After it: the same place as before in another light, fog, rain on the lens fading away.
- Love: {"fill": "fire", "mix": "ramp(t, 0.25, 1.1)", "size": "1 + 0.07 * hit(mod(t, 0.8), 7)"}. Gone: {"fill": "smoke", "mix": "ramp(t, 0.4, 2)", "x": "0.16 * drop(t, 0.4, 2.4)", "stays": true, "linger": 0.5}. Broken: {"fill": "ice", "halves": true, "mix": "ramp(t, 0, 0.35)", "x": "s * 0.05 * spring(t - 0.5, 13, 4)", "y": "(s - 0.3) * 0.08 * spring(t - 0.5, 13, 4)"}. A voice: {"fill": "electric", "colour": "#a9d3ff", "mix": "ramp(t, 0, 0.15) * hit(t, 0.8)"}. Night: {"fill": "glow", "colour": "#8db8ff", "mix": "ramp(t * 1.6 - i * 0.12, 0, 0.5)"}.

Check before you answer: every plate is a name from the library and every prop a name from the objects, written exactly so, every moment exists, the hero words really occur in the lyrics, the words can be read at every time, and the JSON is valid (sums are strings, colours are written as #rrggbb, no comments). Answer with the JSON object alone.
