# Broom Maker

Make your own broom for an [ArcaneMP](https://docs.arcane.mp/) server (Hogwarts Legacy multiplayer).

1. **GET BROOM MODEL**: pick one of the game's 17 brooms and get it as a Blender file, with a rider to show the size.
2. Open it in Blender and add whatever you like. Save.
3. Drop the file on Broom Maker. Choose the name, colours, glow, trail and speed.
4. Put the folder it makes into your server's `resources`.

The starting models are read from your own installed copy of the game. No game files are in this repository.

## Where it stands

- [x] The game's brooms as Blender files
- [x] Reading the edited file back in: `.blend`, `.glb`, `.fbx`, with size limits that say what is too big and by how much
- [x] Writing it as a game broom, with a checker that follows every link in the finished files
- [ ] Trail, colour and speed choices
- [ ] The finished server folder
- [ ] The page with the buttons

Needs Windows, Hogwarts Legacy, Blender 4.5 and Node.js 22.

This is a fan project. It is not connected to Warner Bros. Games, Avalanche Software or ArcaneMP.
