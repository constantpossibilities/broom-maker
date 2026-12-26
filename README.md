# Broom Maker

Make your own broom for an [ArcaneMP](https://docs.arcane.mp/) server (Hogwarts Legacy multiplayer).

1. **Get broom model**: pick one of the game's 17 brooms and get it as a Blender file, with a rider to show the size.
2. Open it in Blender and add whatever you like. Save.
3. Drop the file on Broom Maker. Choose colours, glow, trail, how it comes out, speed and light.
4. **Make my broom**: give it a name of up to 9 letters and say where it goes:
   - **New broom**: comes on top of all the others. Nobody loses theirs, and a server can hold as many as you like.
   - **Replace one**: takes the place of one of the game's brooms.
5. Put it on your server with one click, or download the folder and drop it into the server's `resources`.

In the game, type `/` and the broom's name to get on and off. Admins type `/name settings` for sliders: speed, boost, trail, pull-out and how the broom sits.

## Starting it

Download the zip, unpack all of it, and double-click `Broom Maker.exe`. It needs Windows 10 or 11, Hogwarts Legacy, [Blender](https://www.blender.org) 4.5 or newer and [Node.js](https://nodejs.org) 22 or newer. It finds the game and Blender by itself; if not, choose them under Places.

Windows may warn about the program, because it is not signed: "More info", then "Run anyway". You can also build it yourself in a second from what is in `app` (`app/build.cmd`), or skip it: `app/in the browser.cmd` opens the same tool in your browser.

F11 fills the screen. Closing the window stops the tool; a Blender you opened from it stays open.

The starting models are read from your own installed copy of the game. No game files are in this repository.

## What it takes care of

- Reads `.blend`, `.glb` and `.fbx`.
- Checks the size against what the game runs best with. Too big: it says which part, which way and by how many centimetres, and can shrink it for you. Too many faces: it thins out what you added and says by how much.
- Your textures come along, painted ones and pictures: everything ends up on one sheet of 2048 x 2048 for the whole broom. If a picture is missing, it says which one.
- Glow sits in the grooves, carvings and bark lines of a part, so the broom keeps its shape in daylight. A part can also shine all over: right for lamps and gems.
- 4 trails, 9 kinds of things that fly off, 13 bursts to pull the broom out of and 6 ways it can move while it comes.
- Follows every link in the finished files before it calls a broom ready.
- Asks before it takes another broom's place on your server, keeps a copy, and puts everything back when you take yours off again.

## Where it stands

The files, the page and the server scripts are tested without the game. One new broom was ridden in the game (2026-12-26): it shows up and the rider sits on it properly. The glow it had then looked like flat paint in daylight; the new one, in the grooves, has not been seen in the game yet.

New brooms ride on the game's House Broom, which players cannot buy, so the game's own broom menu calls all of them "House Broom", and their twigs do not sway.

## Tests

Each says at its top what it needs and what it proves.

```
node test/kraken.js                                the unpacker, against the real one (needs engine/oo.exe, see engine/oo.cpp)
node test/all.js                                   all 17 brooms, from the game to a Blender file and back into the game's files
node test/trails.js                                the trails, played without the game
node test/pulls.js                                 the bursts a broom comes out of
node test/moves.js                                 the ways it moves while it comes out
node test/resource.js out/broom-name <docs or ->   the server and client scripts, with pretend players
node test/server.js <server> out/broom-name        putting it on a copy of a server and taking it off again
```

This is a fan project. It is not connected to Warner Bros. Games, Avalanche Software or ArcaneMP.
