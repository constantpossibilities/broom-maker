# Reading and writing the game's files

| File | What it does |
| --- | --- |
| `store.js`, `pkg.js`, `ue.js` | open the installed game's containers, read a file, write new ones |
| `sk.js` | models with bones |
| `tx.js`, `bc.py` | pictures |
| `broom.js` | puts it all together: a broom in the place of one of the game's (`broom`), or a new one next to all of them (`fresh`) |
| `fxkit.js` | reads, changes and plays the game's effects |
| `trails.js` | the trails and the bursts people choose from |
| `check.js` | follows every link in the finished files |
| `kraken.js` | unpacks the game's compressed blocks |
| `oo.cpp` | does the same with the real Oodle library, only to check `kraken.js` against it |

The tool does not need `oo.exe`. Only `test/kraken.js` does: it is `oo.cpp` built together with the Oodle library that comes with Unreal Engine. That library may not be passed on, so the program is not in this repository.
