# Voices and Patches

## 1. Status

| Field | Value |
|---|---|
| Stage | Design agreed in chat on 2026-12-09. Not built. |
| Scope | The web page in `web/`. No firmware. |
| Marks | (Owner) the owner said it. (Proposed) a default the owner has not struck. |

## 2. Problem

1. A patch name such as "Coin in a mug" names a starting point and also names the slot being edited. (Owner raised it, 2026-12-09)
2. Editing or Randomize changes the slot's values, and the slot keeps the name. A lane can read "Coin in a mug" and play something unrelated.
3. The asterisk after an edited patch is the only sign that the name has stopped being true.

## 3. Model

1. The page has three voices, one for each lane. A voice holds its own values. (Owner)
2. The 17 patches are starting points and never change. Loading a patch copies its values into a voice. (Owner)
3. A voice remembers the patch it was last loaded from. (Owner)
4. Two voices can be loaded from the same patch. (Owner)
5. The sliders, the pictures, Trigger and Export one-shot act on one voice at a time, the shown voice. (Owner)
6. A step's own values lie over its lane's voice, as they lie over its lane's sound today.

```
model = {
  voices: [{ from, origin, values }, x3]   from: a patch name. origin: "patch", "random" or "blank".
  lanes:  [{ steps: [{ on, own }, x16] }, x3]   lane l plays voice l.
  shown:  0, 1 or 2
  bpm, picked
}
```

## 4. Names

| The voice | Name shown |
|---|---|
| Loaded, nothing changed | Coin in a mug |
| Loaded, then any value changed | Coin in a mug* |
| After Randomize | Random |
| After Reset sliders | Blank |
| After Reset sliders, then any value changed | Blank* |

1. The asterisk marks a change. (Owner, 2026-12-09, in place of the word "changed")
2. "Random" takes no asterisk, because it names no fixed values. (Proposed)
3. A step's own values do not change its voice's name, as today.

## 5. Page

```
SOUND PARAMETER EDITOR  [1][2][3]  [Coin in a mug* v]  [Reset patch]  [Export one-shot]  Step 11

Sequencer
  1  Patch 10          x . . . ...
  2  Coin in a mug*    . . . . ...
  3  Random            x . . . ...
```

1. Three buttons, 1, 2 and 3, each in its lane's ink, pick the shown voice. They take the place of the dropdown of 17 sounds. (Owner for the buttons, Proposed for the labels)
2. One dropdown beside them lists the 17 patches and loads the chosen one into the shown voice. It is the only place a patch is loaded. Closed, it reads the voice's name. (Owner)
3. Each lane shows its voice's number and name as words, in place of its dropdown. Pressing them shows that voice, as pressing a step does. (Owner)
4. The sliders and the pictures always take the ink of the shown voice's lane.
5. The step note reads "Step 11", since the pressed voice button already names the lane. The row has to fit one line at 1400 px with the longest patch name. (Proposed)
6. Windows under 1400 px have no sequencer, and the three buttons are how a voice is picked there.

## 6. What each control does

| Control | Effect on the shown voice |
|---|---|
| Patch dropdown | Values become the patch's. `from` is the patch, `origin` is "patch". The lane's steps lose their own values, and a picked step is let go. |
| Any slider, dropdown or On button, no step picked | The value changes. The name gains its asterisk. |
| The same, with a step picked | The step's own value changes. The voice is untouched. |
| Randomize | The picked step is let go. Every value lands at random. `origin` is "random". |
| Reset sliders, no step picked | Values become blank. `origin` is "blank". |
| Reset sliders, with a step picked | The step alone goes blank, as today. |
| Reset patch | Values become those of the patch in `from`, whatever the origin. `origin` is "patch". |
| Alt-click on a slider | With a step picked, the voice's value. Otherwise the value of the patch in `from`, or the blank value when `origin` is "blank". |
| Trigger | Plays the shown voice, or the picked step. |
| Export one-shot | Saves the same. The file takes the voice's name without the asterisk, as in `coin-in-a-mug.wav` and `random.wav`. |

1. Loading a patch has no confirm and no undo. (Owner accepted the loss, 2026-12-09)
2. Choosing the patch a voice already names does nothing, because the dropdown reports no change. Reset patch does that job.

## 7. Saving

1. The saved data moves to version 2 and holds, for each voice, `from`, `origin` and the values that differ from that starting point.
2. Version 1 data is read once and carried over. Each lane's sound becomes that lane's voice, with the edits saved for it. The shown voice is the lane whose sound was shown, or voice 1. (Proposed)
3. Edits saved for a patch that is on no lane are dropped at that point. (Owner accepted, 2026-12-09)
4. A first visit loads Patch 10, Patch 2 and 808 kick with today's default pattern, and shows voice 1. (Proposed)

## 8. Decisions this replaces

All in `grill-sequencer.md`.

| Was | Now |
|---|---|
| Two lanes cannot use the same patch. (Owner) | Two voices can start from the same patch. |
| Each lane has a dropdown. (Owner) | A lane shows its voice's name, and the one dropdown is in the editor. |
| One dropdown named Sound lists the 17 sounds. (Owner) | Three voice buttons, and a dropdown that loads a patch. |
| Every patch's changes persist. (Owner) | Each voice's values persist. A patch holds no changes. |
| A first visit opens on Patch 1. (Proposed) | A first visit shows voice 1, loaded from Patch 10. |
| An edited patch has an asterisk in every dropdown that lists it. (Owner) | A changed voice has an asterisk after its name. The dropdown's list shows plain patch names. |

## 9. Code

| File | Change |
|---|---|
| `web/model.js` | `voices` in place of `sounds`, lanes without a sound name, `shown` as a number. Loading, naming, Randomize and Reset set `origin`. Reading version 1 data. |
| `web/store.js` | Version 2. Version 1 is passed to the model to carry over, and any other version is dropped as today. |
| `web/app.js` | Voice buttons, the loading dropdown, lane names, and every place that reads `model.shown` or a lane's sound. |
| `web/index.html`, `web/app.css` | The title row and the lane's first column. Tokens only. |
| `web/synth.js`, `web/engine.js`, `web/export.js` | No change. The engine already runs one voice a lane. |
| `tools/check_web_page.html` | The checks that choose a sound or a lane's sound are rewritten for voices. New checks cover the five names, loading, the two-voices-one-patch case and version 1 data. |
| `grill-sequencer.md` | The replaced decisions are struck and point here. |

## 10. Not included

1. Saving a voice as a new patch, or any list of the user's own sounds.
2. Undo for loading a patch.
3. More or fewer than three voices.
4. Choosing a patch on the hardware. SPEC 16.5 question 2 stays open.
