<h1 align="center">Lyric Wallpaper</h1>

<p align="center">Live Spotify lyrics on your Windows desktop, behind the icons, in a world made from each song's cover.</p>

<p align="center"><img src="docs/demo.webp" width="896" alt="Large lyrics appear word by word over photo scenes: a fairground, a city at night, breaking glass and a storm at sea. It ends in space, among planets."></p>

<p align="center"><a href="https://github.com/tarush-commits/lyric-wallpaper/releases/latest/download/Lyric.Wallpaper.exe"><img src="docs/download.svg" width="340" alt="Download for Windows"></a></p>

<p align="center">64-bit Windows, 139 MB, free. One .exe, no installer. <a href="https://github.com/tarush-commits/lyric-wallpaper/releases">All versions</a></p>

The lyrics and song names in these pictures are made up.

## What it does
- **Lyrics in time with the song**, word by word, on the desktop itself.
- **A new look for every song.** The colours and scene come from the cover, and the scene moves with the beat.
- **Divinity** (optional) has Claude write a scene plan for the whole song. It needs Claude Code installed and signed in, and it uses your own Claude plan.
- **Sonoverse** turns the songs you have played into a galaxy you can fly through.
- **Hide icons** clears the desktop with one button.

<p align="center"><img src="docs/control-window.webp" width="760" alt="The control window, with a song timeline and settings for Divinity, the scene and the pointer"></p>

## Start it
1. Download `Lyric.Wallpaper.exe` and open it.
2. Play a song in the Spotify app, or on Spotify's website in the Brave browser.
3. Click the Lyric Wallpaper icon near the clock to open the control window.

The app downloads two image models (about 280 MB) from GitHub once.

## "Windows protected your PC"
Windows may show this the first time you open the app. The file is not signed with a paid certificate, so Windows does not know who made it. If you want to run it, choose **More info**, then **Run anyway**.

You can first check that your file is the one published here. In PowerShell, in the folder you downloaded it to:

    Get-FileHash .\Lyric.Wallpaper.exe

The result should match the SHA-256 on the [release page](https://github.com/tarush-commits/lyric-wallpaper/releases/latest). You can also read the code and build the app yourself, as described below.

On some Windows 11 PCs, Smart App Control blocks unsigned apps and has no "Run anyway" choice. The app won't run on those PCs while it is on.

## What it uses while running
- lrclib.net for lyrics, and Apple's public music search for a large cover (both get the song's title and artist)
- two image models, fetched once from GitHub: ISNet (cut-out) and Depth Anything V2 small (landscapes)
- Windows' media controls for the song, and the loudness of the speakers for beats (never recorded)
- the left mouse button, and the wheel while Sonoverse is open, on the desktop only
- Sonoverse counts the songs played, in `sonoverse.json` beside the settings; it never leaves the computer. Its maps are credited in `web/space/CREDITS.txt`

Settings, artwork and the log are in `%LOCALAPPDATA%\LyricWallpaper`.

## Build it
Use Microsoft's .NET 10 SDK, from the `app` folder:

    dotnet publish -c Release -o ..\out

`app/models/faces.onnx` is yunet_n_640_640.onnx from github.com/ShiqiYu/libfacedetection.train (BSD-3).

## About this copy
Version 3.9.0. It differs from the author's own build in a few places: the start picture is a plain placeholder instead of a real album cover, one song's hand-made scene is left out, and so are seven photos whose licence could not be confirmed.

## Licence
The code of Lyric Wallpaper is under the [MIT licence](LICENSE). That covers only this project's own work. The photos, space maps, fonts, models and libraries stay under their own licences, listed below and in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

## Credits
- Photos: [PHOTO-CREDITS.md](PHOTO-CREDITS.md) (CC BY 2.0)
- Space maps: [web/space/CREDITS.txt](web/space/CREDITS.txt); `milkyway.jpg` is CC BY-SA 4.0
- Fonts (SIL Open Font License), matter.js and Phosphor Icons (MIT), and the face model (BSD-3): licence files are beside them
- The pictures in `docs` show some of these photos and space maps, under the same licences

Not connected with Spotify or Apple.
