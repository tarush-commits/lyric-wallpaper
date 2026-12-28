// Invented history for real-looking pictures; the palettes are those of real covers.
const D = 864e5, now = Date.now();
const rows = [
 ["We Don't Talk Anymore (feat. Selena Gomez)", 'Charlie Puth, Selena Gomez', 64, 60, 0, 'theme/', 'ocean'],
 ['Attention','Charlie Puth',17,50,3,'','neon'],['One Call Away','Charlie Puth',6,44,9,'','cosmic'],['Dangerously','Charlie Puth',2,30,12,'','lava'],['How Long','Charlie Puth',28,40,2,'',''],
 ['West Coast','Lana Del Rey',44,90,1,'worlds/puth/','ocean'],['Dark Paradise','Lana Del Rey',108,120,0,'worlds/night/','forest'],['Ultraviolence','Lana Del Rey',18,80,4,'worlds/night/','storm'],['Diet Mountain Dew','Lana Del Rey',23,70,1,'worlds/snake/','neon'],['Summertime Sadness','Lana Del Rey',9,100,95,'','lava'],['Born To Die','Lana Del Rey',3,20,8,'','ice'],
 ['So High School','Taylor Swift',52,30,0,'worlds/print/','cosmic'],['Love Story (Taylor’s Version)','Taylor Swift',16,30,60,'worlds/print/','forest'],['Fortnight','Taylor Swift',7,28,5,'','desert'],
 ['Treat You Better','Shawn Mendes',41,55,2,'worlds/snake/','ocean'],['Imagination','Shawn Mendes',12,33,3,'worlds/night/',''],['Mercy','Shawn Mendes',4,33,10,'','storm'],
 ['Sorry','Justin Bieber',19,64,7,'','desert'],['Lush Life','Zara Larsson',8,63,20,'','neon'],['Billie Jean','Michael Jackson',33,50,6,'','neon'],['Beat It','Michael Jackson',5,50,6,'','lava'],
 ['Bad At Love','Halsey',11,48,14,'','lava'],['Training Season','Dua Lipa',14,48,4,'','storm'],['Break My Heart','Dua Lipa',6,48,15,'','ice'],['Let Me Love You','DJ Snake, Justin Bieber',3,64,40,'','cosmic'],['Snowman','Sia',42,45,9,'','ice'],['Blinding Lights','The Weeknd',47,70,5,'','neon'],['Starboy','The Weeknd',21,70,8,'','cosmic'],['Kesariya','Arijit Singh',55,80,2,'','desert'],['Tum Hi Ho','Arijit Singh',26,80,12,'','storm'],['Channa Mereya','Arijit Singh',15,80,20,'','ocean'],
];
const W = { ocean:'black waves on the sea', lava:'lava river, fire', ice:'snow and ice, frozen glacier', storm:'storm, lightning, dark clouds and rain', desert:'desert dunes of sand', forest:'misty forest of pines and moss', neon:'neon street in a city', cosmic:'galaxy, stars and nebula' };
const songs = rows.map(([title, artist, plays, first, last, world, kind], i) => ({ id: 's' + i, title, artist, album: '', duration: 218, plays, first: now - first * D, last: now - last * D, scar: 0, seen: 9, world, score: kind ? 'data:application/json,' + encodeURIComponent(JSON.stringify({ note: W[kind] })) : null }));
module.exports = { songs, links: [['s0','s4',5],['s0','s14',4],['s5','s6',9],['s6','s8',6],['s6','s11',7],['s11','s14',3],['s28','s29',5],['s26','s19',4]], now: 's6', playing: true };
