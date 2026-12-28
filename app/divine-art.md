Study the song at the end: what it is about, how it moves from start to finish, and which few words carry it. Then write its score: the JSON that a live wallpaper plays along with the song. It should look like the work of a poster designer who had one strong idea for this song and no other.

# What makes it good
- One idea, taken from the lyrics, that the whole world is built on (a song about losing touch: two birds on one telephone wire that snaps). Avoid the first cliché.
- A story: calm at first, building through the verses, transformed at the main chorus, settled at the end. Everything moves smoothly from one state to the next; only the drop itself is sudden.
- Flat cut-paper or screen-print pictures with crisp edges, two or three colours from the cover plus one accent. Big shapes, real detail in the few things that matter. No blurry gradients, no stock icons.
- 3 to 6 hero words. Each acts out what it means, once, clearly. All other words just stand there.
- Each big chorus brings something the song has not shown yet, in the whole scene and not only in the words.
- Words must stay readable: strong contrast with whatever is behind them at that time. Watch the moment the background changes.

# The stage
The screen is 100 wide and 100 high. The artist's photo stands at x 8 to 46, in front of your `back` layer; never imitate or cover the face. Words appear at x 47 to 83, y 15 to 84. Desktop icons sit at the far left and right edges. Pictures are drawn in pixels for a screen 1920 by 1080.

# The score
{
 "note": one sentence of at most 100 characters: what the song is and why this world,
 "cues": {"drop": "H1", ...}: names for moments, in lower case letters and digits,
 "freeze": {"from": "drop-0.4", "to": "drop"}: optional, time stands still,
 "stage": {"drain": sum, "shake": sum, "zoom": sum}: the whole picture; drain 0..1 takes the colour out, shake 0..1, zoom 1..1.1. Use them for the countdown into the drop: colour drains, things tremble, everything freezes, then the drop,
 "eras": [{"colour": "#..", "face": "heavy"}, {"from": "drop", "colour": "#.."}]: how words look from a moment on; face is heavy, sharp or soft,
 "heroes": {"fire burn": act, "fall": [act, act]}: single words in lower case without punctuation, several spellings in one key; a list is used in turn,
 "lines": {"12": {"split": [2,1], "words": {"0": act}}}: optional, for single lines; split is how many words stand in each row,
 "art": {"name": "<svg xmlns='http://www.w3.org/2000/svg' width='..' height='..' viewBox='..'>..</svg>"}: 8 to 20 pictures; use single quotes inside; no text, scripts, images or links in them,
 "actors": [...]: 12 to 45, drawn in this order,
 "poster": {"at": "end", "heroes": ["word", "word"], "colours": ["#..","#.."], "side": "#..", "ink": "#..", "back": [{"art": "name", "x": 50, "y": 50, "size": 1}]}: the finale, a sheet of 1080 by 1500 with the artist at the lower left and the hero words on top; "ink" must be readable on "back"
}
A moment is "L6" (a line), "L6.2" (its third word), "H1" "H2" "H3" (start of the first, second, third big chorus), "H1e" (its end), "end" (end of the last line) or a cue, each with optional seconds: "drop-1.5". A chorus is a run of lines that come back elsewhere in the song; ones in the first sixth of the song don't count. If the song has no such run, use L moments.

An actor is {"art": name, "at": moment, "from": moment, "to": moment, "count": n, "layer": "back" or "front", "hold": [50,50], "away": 0.5, "x": sum, "y": sum, "size": sum, "turn": sum, "wide": sum, "tall": sum, "show": sum}.
- hold: the point of the picture, in hundredths, that is placed at x, y and that it turns around. away: how much it follows the pointer, 0 far to 2 near.
- Only from..to is it drawn; without them, always. Keep counts low: at most 90 for one actor, 500 for all that show at once.
- "beside": "fire" ties it to a hero word while that word is sung; then x and y are counted from the word's middle in letter heights, size 1 is 100 pixels to a letter height, and t starts with the word.
- A line instead of a picture: {"curve": 1, "colour": "#..", "weight": 3, "points": 40, "x": sum with u, "y": sum with u, "drawn": sum 0..1}, where u runs 0..1 along it.
- "front" lies in front of the words, still behind the artist: only for a low foreground.

An act is any of {"x","y" in letter heights, "turn" and "skew" in degrees, "size","wide","tall","show","deep" (thickness of the block behind it, 0.03 to 0.07),"mix" (0..1 towards colour2)} as sums that run per letter, plus "colour", "colour2", "side", "halves": true (each letter torn in two; s is -1 above and 1 below), "stays": true with "linger": seconds (it goes on moving after the line ends; only for what leaves the screen). When you set "show" yourself, begin with ramp(t, 0, 0.08).

A sum is a number or text such as "50 + 3 * sin(t * 2 + i)". Only + - * / ( ) and:
t seconds since "at" (for a word: since it is sung), now seconds into the song, every cue as seconds since it (negative before), i number of this copy or letter, n how many, c the same from -1 to 1, r q z fixed random 0..1 for this copy, kick 1 on every beat and falling, bass, high 0..1;
sin cos abs exp floor sqrt sign min max pow mod(a, b) clamp(v, 0, 1) noise(v);
ramp(t, a, b) 0 before a, 1 after b, smooth; rush(t, a, b) fast then settling; drop(t, a, b) slow then fast, as things fall; spring(t, 14, 5) goes to 1, overshoots and rings; hit(t, 6) is 1 at t = 0 and dies away, 0 before; if(v, a, b) is a when v > 0, else b.
There are no other names, no comparisons and no powers with ^.

# Parts that work
- A full background is a picture of 2100 by 1200 at x 50, y 50. To change the world, lay the new one under the old and move, tear or shrink the old one away.
- A hill: 2200 by 500 with hold [50, 0] at y 74.
- Rain: {"art": "drop", "count": 80, "at": "H2", "from": "H2", "to": "H2e+2", "x": "r * 108 - 4", "y": "mod(t * (0.9 + q * 0.6) + z, 1) * 125 - 15", "size": "0.4 + q * 0.5", "show": "0.7 * ramp(t, 0, 0.6) * (1 - ramp(h2end, 0, 2))"}, with "h2end": "H2e" among the cues.
- A burst: x "50 + c * (30 + 40 * r * rush(t, 0, 1.6))", y "50 - (30 + 55 * q) * rush(t, 0, 0.9) + 70 * t * t * (0.35 + z * 0.4)".
- A word that falls apart: {"turn": "150 * (r - 0.5) * drop(t, 0.9 + i * 0.1, 2.2 + i * 0.1)", "y": "4 * drop(t, 0.9 + i * 0.1, 2.2 + i * 0.1)", "stays": true, "linger": 1}.
- A word torn in two: {"halves": true, "x": "s * 0.05 * spring(t - 0.3, 13, 4)", "y": "(s - 0.3) * 0.08 * spring(t - 0.3, 13, 4)"}.

Check before you answer: every picture named exists, every moment exists, the words can be read at every time, and the JSON is valid (sums are strings, no comments). Answer with the JSON object alone.
