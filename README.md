# Lyric Wallpaper

A Windows app that shows live Spotify lyrics on the desktop, behind the icons. Each song gets a world made from its own cover.

**[Download the app](https://github.com/tarushstar-commits/lyric-wallpaper/releases/latest)** for 64-bit Windows. It is one .exe and needs no installer.

Build it with Microsoft's .NET 10 SDK, from the `app` folder:

    dotnet publish -c Release -o ..\out

`app/models/faces.onnx` is yunet_n_640_640.onnx from github.com/ShiqiYu/libfacedetection.train (BSD-3).

What it uses while running:
- lrclib.net for lyrics, and Apple's public music search for a large cover (both get the song's title and artist)
- two image models, fetched once from GitHub: ISNet (cut-out) and Depth Anything V2 small (landscapes)
- Windows' media controls for the song, and the loudness of the speakers for beats (never recorded)
- the left mouse button, and the wheel while Sonoverse is open, on the desktop only
- Sonoverse counts the songs played, in `sonoverse.json` beside the settings; it never leaves the computer. Its maps are credited in `web/space/CREDITS.txt`

Settings, artwork and the log are in `%LOCALAPPDATA%\LyricWallpaper`.

## About this copy
Version 3.9.0. It differs from the author's own build in a few places: the start picture is a plain placeholder instead of a real album cover, one song's hand-made scene is left out, and so are seven photos whose licence could not be confirmed.

"Divinity" needs Claude Code installed and signed in on the computer.

## Licence
The code of Lyric Wallpaper is under the [MIT licence](LICENSE). That covers only this project's own work. The photos, space maps, fonts, models and libraries stay under their own licences, listed below and in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

## Credits
- Photos: [PHOTO-CREDITS.md](PHOTO-CREDITS.md) (CC BY 2.0)
- Space maps: [web/space/CREDITS.txt](web/space/CREDITS.txt); `milkyway.jpg` is CC BY-SA 4.0
- Fonts (SIL Open Font License), matter.js and Phosphor Icons (MIT), and the face model (BSD-3): licence files are beside them

Not connected with Spotify or Apple.
