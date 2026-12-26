# Reading and writing the game's files

| File | What it does |
| --- | --- |
| `store.js`, `pkg.js`, `ue.js` | open the installed game's containers, read a file, write new ones |
| `sk.js` | models with bones |
| `tx.js`, `bc.py` | pictures |
| `fxkit.js` | trails, made out of the game's own effects |
| `oo.cpp` | unpacks the game's compressed blocks |

`oo.exe` is not in this repository. It is `oo.cpp` built together with the Oodle library that comes with Unreal Engine, and that library may not be passed on. Build it once on a PC with Unreal Engine and put it here.
