# Sequencer for the web page

Written 2026-12-04 from an interview with the owner. Built in `web/` and pushed to `main` on 2026-12-05.

Each line is marked (Owner) when the owner said it and (Proposed) when it is a default the owner has not struck.

## Plan

The page in `web/` gains a drum machine. It has three lanes of 16 steps, a BPM and a Play button. Each lane triggers one of the 17 patches, and one dropdown chooses which of them the sliders show. A step can be picked and given its own slider values. The browser saves every change.

| Part | What it is |
|---|---|
| Sounds | 17 patches, each with its own saved slider values |
| Lane | One sound and 16 steps that are on or off |
| Step | On or off, with its own values for any slider the person changed while it was picked |
| Sequencer | Three lanes, BPM, Play, pinned to the bottom of the window |
| Saved state | Changed sounds, each lane's sound, the steps and their own values, the BPM, the sound last shown |

## Open Questions Resolved

| # | Question | Answer |
|---|---|---|
| 1 | Can two lanes use the same patch? | No. (Owner) |
| 2 | What are the sliders for? | They are the parameter controls for one instrument at a time, as on the CMY. (Owner) |
| 3 | What happens when a lane is triggered while it still sounds? | It is a drum machine. Every sound is a one-shot. (Owner) |
| 4 | How does a lane get its sound? | Each lane has a dropdown. (Owner) |
| 5 | What does a first visit show? | Three patches on the lanes and every step off. (Owner) |
| 6 | How does the sequencer fit a phone? | It does not, for now. The sequencer is desktop only. (Owner) |
| 7 | Where does the sequencer sit on a desktop? | In the sliders' column, below the sliders, pinned to the bottom of the window at all times. (Owner) |
| 8 | Where does this spec live? | `grill-sequencer.md` at the top of the repo. (Owner) |
| 9 | What does it look like? | The proof the owner saw on 2026-12-04, recorded under Design. (Owner) |
| 10 | Can one step sound different from the rest of its lane? | Yes. A step can be picked and a parameter changed for that step alone. (Owner) |
| 11 | How is a step picked? | A click on a step that is on picks it. (Owner) |
| 12 | How is a sound chosen for the sliders? | One dropdown replaces the bank of patch buttons. (Owner) |
| 13 | What language does the page's wording use? | Synthesis language, not metaphors. (Owner) |
| 14 | Do Size and Starting pitch both stay? | No. They are consolidated into Starting pitch. (Owner) |
| 15 | Is it "ring time" or "decay"? | Decay. (Owner asked, see Wording) |
| 16 | Is it "pitch drop"? | No. It goes both directions, so it is Pitch bend. (Owner) |
| 17 | May the sliders scroll? | No. Every slider fits its space with no scrolling. (Owner) |
| 18 | What tells the person which sound the sliders are changing? | A title above the sliders with the patch's name. No line of explanation. (Owner) |
| 19 | Does a randomized sound stay? | Yes. It persists in the shown patch until "Reset patch". The three user settings this row first spoke of were removed on 2026-12-05. (Owner) |
| 20 | What about the phone? | No sequencer there, and otherwise the same synth layout as the desktop. (Owner) |

## Decisions

### Sounds

1. The page has 17 sounds, all patches. The three user settings, User 1 to User 3, were removed on 2026-12-05. (Owner)
2. One dropdown named Sound lists the 17 sounds and replaces the bank of patch buttons. It sits at the head of the sliders. (Owner)
3. The title "SOUND PARAMETER EDITOR" sits before the dropdown. (Owner)
4. "Reset sliders" gives a blank sound on the shown patch. (Proposed)
5. Choosing a sound in the dropdown shows it on the sliders and the two pictures. (Owner)
6. Every slider change is saved to the shown sound, unless a step is picked (see Per-step automation). (Owner)
7. A randomized sound persists in the shown patch. (Owner)
8. Randomize always changes the shown sound and never one step. With a step picked, it lets the step go and randomizes the lane's sound. (Owner)
9. Randomize on a patch, and "Reset sliders" on any sound, are saved the same way. (Proposed)
10. Every patch's changes persist. (Owner)
11. Changes to a patch persist until the "Reset patch" button is pressed. (Owner)
12. "Reset patch" puts the shown patch back to the values it ships with. It sits beside the Sound dropdown. (Proposed)
13. One sound is always shown. The page opens on the sound last shown, and a first visit opens on Patch 1, the first sound in the dropdown. (Proposed)

### Sequencer

1. The sequencer has three lanes. Each lane has 16 steps. (Owner)
2. A step is a sixteenth note, and the 16 steps loop. (Proposed)
3. Each lane has a dropdown of the 17 sounds. (Owner)
4. Two lanes cannot use the same sound. A sound that is on another lane is greyed out in the dropdown. (Owner)
5. A step that is on triggers its lane's sound. Every sound is a one-shot, so it plays whole and has no note length. (Owner)
6. The three lanes play together. A new trigger on a lane restarts that lane's sound, and the old hit fades over the 4 ms the page uses now. (Owner for the drum machine behaviour, Proposed for the fade)
7. BPM runs from 40 to 240 in whole numbers and starts at 120. A BPM change is heard at once. (Proposed)
8. One Play button starts and stops the pattern. Play starts at step 1. After Stop, sounds that have started play to their end. (Proposed)
9. The step being played lights up. (Proposed)
10. While the pattern plays, a parameter changes live and not on mouse-up. The change is audible inside a sound that is already playing, and each new trigger uses the slider's position at that moment. (Owner)
    1. A sound that is playing takes the new values at the place it has reached. Every partial's wave carries on unbroken, and the sound crosses over to its new form in 10 ms. (Proposed)
    2. A slider let go while the pattern plays does not trigger the sound by itself. The Trigger button still triggers the shown sound at any time.
11. A first visit finds a default pattern, and "Reset sequencer" gives it back. It is Patch 10 on lane 1 with step 1 on, Patch 2 on lane 2 with steps 5 and 13 on, and 808 kick on lane 3 with steps 1, 5, 9 and 13 on, at 120 BPM. (Owner)
    1. A Patch 11 was added for lane 1 on 2026-12-05 and removed the same day. (Owner)
12. A "Reset sequencer" button sits to the left of "Clear step parameters". (Owner)
13. "Reset sequencer" puts the default pattern back, removes every step's own values and sets the BPM to 120. The sounds keep their slider values. (Proposed)
14. A "Quantize" button sits at the head of the Repeats section, to the right of its title and of the section's On button. (Owner)
15. While Quantize is on, the sound's repeat time is held to a length tied to the BPM, and the nearest one inside the slider's 20 to 500 ms is used. The lengths are a variety that set the repeats against the pattern's beat, not only halves and doubles. (Owner)

| Kind | Lengths | Read on the Time slider as |
|---|---|---|
| A beat split evenly | In 3, 5, 6, 7, 8, 12 or 16 | "beat ÷ 3" and so on |
| A count of steps | 1, 1.5, 2, 3, 4, 5, 6, 7 or 8 steps | "3 steps" and so on |

A beat is four steps. At 120 BPM the lengths inside the slider's range run from beat ÷ 16 at 31.25 ms to 4 steps at 500 ms. (Proposed for the list and the names)
16. Quantize is on or off for a patch as a whole. It is not step-dependent, so a picked step cannot have its own. (Owner)
17. The Time slider keeps its own position while Quantize is on, so turning Quantize off gives the old time back. Speed-up and Random still move later repeats off the grid. (Proposed)
18. The sub oscillator and the repeats each have a button that turns them on or off. It sits just to the right of the section's title. (Owner, 2026-12-05)
    1. The button reads "On" or "Off". Every sound ships with both on. (Proposed)
    2. While the sub oscillator is off the sound has none. While the repeats are off the sound is triggered once. The section's sliders turn grey, still move, and keep their values, so switching back on gives the same sound again. (Proposed)
    3. The button works as a slider does. With a step picked it changes that step alone, and its edge turns to the lightest ink. Quantize, beside it, still belongs to the sound as a whole. (Proposed)
    4. Randomize leaves both buttons as they are. (Proposed)

### Per-step automation

1. The person can pick one step and change a sound parameter for that step alone. (Owner)
2. A click on a step that is off turns it on. A click on a step that is on picks it. A click on the picked step turns it off. (Owner)
    1. Any action on a lane shows that lane's sound on the sliders: a step turned on or off, a new sound for the lane, or a right-click that clears a step. A step picked on another lane is let go. (Owner)
3. One step is picked at a time. Escape, or a choice in the Sound dropdown, lets the picked step go. (Proposed)
4. Every parameter can be changed this way, all the sliders and the wave shape. (Proposed)
5. Picking a step shows its lane's sound on the sliders, with that step's own values in place. A slider moved while a step is picked changes that step only. (Owner)
6. While a step is picked, the Sound dropdown shows the lane's sound, and "Lane 1, step 5" reads beside it in the lightest ink after a dot in the lane's ink, with that step's lane and number. (Proposed)
7. A parameter the step has not changed follows the lane's sound, so a later change to the sound is heard on that step too. (Proposed)
8. A step's value that equals the sound's value does not count as a change. (Proposed)
9. A picked step has a ring around it. A step that holds its own values has a dot in its middle. While a step is picked, each slider it has changed is in the lightest ink where the others are in the lane's ink. (Owner for the mark, 2026-12-05 for its colour)
10. A "Clear step parameters" button removes all of the picked step's own values. It is greyed out while the picked step has none. (Owner for the name, Proposed for the button)
11. A right-click on a step removes that step's own values, whether or not it is picked. (Owner)
12. A change to a picked step's parameters can trigger the sound only while the transport is stopped, and then only with the tick on. While the pattern plays, a step's sound is triggered by its step or by the Trigger button. (Owner)
    1. The Trigger button plays the picked step's version of the sound. (Proposed)
13. A lane whose sound is changed in its dropdown loses its steps' own values. Its steps stay on or off. (Owner)
14. A step keeps its own values when it is turned off. (Proposed)
15. The browser saves each step's own values with the steps. (Proposed)
16. Each step with its own values holds its own worked-out wave. A change to the lane's sound works every such step out again, so a lane on Patch 10 with all 16 steps changed takes about 21 s. (Proposed)

### Screen sizes

1. The sequencer is desktop only. The phone gets no sequencer for now. (Owner)
2. Desktop means a window 1400 px wide or wider. That is the narrowest window whose five slider columns hold every name and value on one line. (Proposed)
3. The sequencer sits in the sliders' column and is pinned to the bottom of the window at all times. The sliders scroll above it. At the end of the page it rests below the last slider group. (Owner)
4. The left column, which holds Trigger and the two pictures, stays pinned beside it. (Owner)
5. Narrower screens keep the Sound dropdown, the saving and "Reset patch". (Proposed)
6. Apart from the sequencer, the synth's layout is the same on every screen, the phone included. (Owner)

### Design

The owner chose this design from a proof on 2026-12-04. (Owner)

![The page in a 1512 by 850 window, with every slider and the sequencer on one screen](grill-sequencer.png)

The picture is the built page with steps switched on and lane 2, step 11 picked. That step holds its own Starting pitch, so it has an outline and a dot in the lightest ink, and the Starting pitch slider is in the lightest ink with a dot before its name. A first visit has every step off.

| Part | Design |
|---|---|
| Sound | The dropdown at the head of the sliders, in bold, with "Reset patch" beside it and the picked step's name after that. |
| Trigger row | Trigger, Randomize and "Reset sliders", with Trigger filling the spare width. |
| Sliders | Six titled sections in five columns, under a title that names the sound. See Sliders in one screen. |
| Panel | A bordered panel with square bottom corners that meet the window's bottom edge. It is 276 px tall. |
| Title | "Sequencer", at the left of the first row. |
| Play | A button after the title, at least 96 px wide. It reads "Stop" while the pattern plays. |
| BPM | A slider 320 px wide beside Play, with its name at the left and its value at the right, like the other sliders. |
| Reset sequencer, Clear step parameters | Two buttons at the right end of the first row, in that order. |
| Step numbers | 1 to 16 above the steps, in support text. |
| Lane | A dropdown at the left, then 16 steps. The three dropdowns are the same width, sized to the longest sound name. |
| Step | 44 px tall. The 16 steps share the lane's remaining width equally, 8 px apart, with 8 px more before steps 5, 9 and 13. |

| Step state | Fill | Border |
|---|---|---|
| Off | `--ctrl-bg` | `--border` |
| Off, pointed at | `--accent-soft` | `--border` |
| On | `--accent` | `--accent` |
| On, pointed at | `--accent-hover` | `--accent-hover` |
| Being played, off | `--border` | `--text-dim` |
| Being played, on | `--text` | `--text` |

| Step mark | Design |
|---|---|
| Picked | An outline around the step in the lightest ink, `--pick` (Owner) |
| Holds its own values | An 8 px dot in the lightest ink with a dark edge at the step's middle (Proposed) |
| Slider the picked step has changed | The slider is in the lightest ink where the others are in the lane's ink. Its value is bold and a dot sits before its name. (Owner) |

The lightest ink, `--pick`, marks the picked step and whatever belongs to one step alone. The owner first asked for a yellow outline because blue and grey alone could not be read apart. Yellow became lane 3's ink on 2026-12-05, so the mark moved to the lightest ink.

### Lane inks

1. Each lane has its own ink: cyan for lane 1, magenta for lane 2 and yellow for lane 3. (Owner, 2026-12-05, from a proof picture)
2. A lane's lit steps are in its ink, and its dropdown has the ink down its left edge. (Owner)
3. While the patch shown is a lane's, the sliders, the On buttons and the Trigger button are in that lane's ink, and the Sound dropdown has the ink down its left edge. (Owner)
4. A patch that no lane plays leaves them in the page's accent blue. (Proposed)
5. Play and the BPM slider belong to no lane and are in the lightest ink. (Owner, from the proof picture)
6. The sliders of a section that is turned off stay grey, in `--text-dim`. Chrome draws a slider's track white when the slider's colour is darker than that. (Measured)
7. The name of the picked step is in the lightest ink after a dot in the lane's ink. Magenta as the colour of 15 px words on the page measures APCA Lc 49 against a need of 60. (Measured)
8. The Trigger button's dark words on each ink measure Lc 74 on cyan, 51 on magenta and 87 on yellow. They are 20 px bold, which needs 45. (Measured)
9. The tokens are `--lane-1` to `--lane-3`, each with a `-hover` and a `-soft`. The page sets `data-lane` on a lane's row, on the sliders and on the pictures, and everything inside reads the lane's ink as `--accent`. (Proposed)

### Partial colours

1. Each partial has a colour of its own, in a progressive rainbow. The colour shows on the partial's loudness and decay marks and in the Waveform picture. (Owner, 2026-12-05)
2. The first partial is red and the last is violet. The rest lie evenly between by hue, so a sound with 3 partials and a sound with 24 both run the whole rainbow. A partial's detuned copy has its partial's colour. (Proposed)
3. Every colour is as light and as strong as the others. Four tokens in `web/tokens.css` hold them: `--partial-l` at 0.76, `--partial-c` at 0.15, and the hues `--partial-hue-first` at 25 and `--partial-hue-last` at 305, in OKLCH. (Proposed)
4. The Waveform picture splits each column of the wave among the parts sounding at that time, by their loudness. (Proposed)
    1. A partial's loudness there is its level after the low-pass, following its attack, hold and decay, summed over every trigger.
    2. The sub oscillator's share is white and lies nearest the middle line. Partial 1's lies next, and the shares run outward to the last partial's.
    3. Where no partial and no sub oscillator sounds, the wave is grey.
    4. The wavefold and FM add content that belongs to no one partial. The split does not show them apart.
5. The partial under the pointer turns white, as before.

### Playhead

1. A sound that is playing has a playhead in the Waveform picture, a white line 2 px wide, whether or not the pattern is running. (Owner, 2026-12-05)
2. The playhead shows only while the sound that is playing is the one in the picture. (Owner)
    1. The Trigger button's sound has one while the dropdown still shows what was triggered.
    2. A lane's sound has one on every step while the lane's patch is the one in the picture, whether or not the step holds values of its own and whether or not a step is picked. (Owner, 2026-12-05: the playhead did not show for a step with its own values.)
    3. A sound is one shot, so the picture has one playhead. When the Trigger button's sound and a lane's sound are both the one in the picture, the playhead follows the newer trigger and starts over there. (Owner, 2026-12-05)
    4. A sound that is triggered again keeps its playhead until the new trigger is heard, so the line does not blink out between the two. (Proposed)
3. The engine reports each sound as it starts and as it ends, with the audio clock's time of the sample it happened on. The page times the playhead from that time, less the time the sound takes to leave the machine. (Proposed)
4. A value that changes while the sound plays leaves the playhead where it is, because the sound carries on from the same place. (Proposed)

| Window width | Sequencer width | Step width |
|---|---|---|
| 1399 px and narrower | Not shown | |
| 1400 px | 904 px | 35 px |
| 1440 px | 944 px | 38 px |
| 1512 px | 1016 px | 42 px |
| 1728 px | 1232 px | 56 px |

1. The design adds two tokens to `web/tokens.css`, `--bpm-w` at 320 px and `--play-w` at 96 px. Every other value is a token the page already has.
2. The left column spans both rows of the page grid, the sliders' row and the sequencer's row. That keeps it pinned beside the sequencer.
3. A sequencer that runs across the full page width is ruled out. The pinned left column slides over it at the bottom of the page.
4. The design adds one more token, `--sliders-max-h` at 552 px.

### Signal chain

This is the order `web/synth.js` builds a sound in, and the panel's sections follow it.

1. Repeats (Bounciness) sets when each trigger lands, how loud it is and how far its pitch is moved. It sits last on the panel, because every other section describes one trigger.
2. Each trigger starts the bank of partials. Each partial is one oscillator. Partials sets its pitch, its start time, its loudness and its wave, and adds a detuned copy. Timbre, FM amount lets the partial below move its pitch. Pitch bend moves every pitch at the start.
3. Each partial has its own amp envelope from the moment it starts: attack, hold, then decay.
4. The partials are summed and pass through the low-pass. Timbre, Low-pass cutoff sets it.
5. The sub oscillator joins after the low-pass, so the filter does not touch it.
6. Timbre, Wavefold folds the sum, sub oscillator included.
7. The result is brought to the common loudness and played.

### Length and Position replaced

1. Exciter, Length became Timbre, Low-pass cutoff, in Hz from 200 Hz to 20 kHz, with right as brighter. The sound is the same, because the cutoff is 1 over the pulse's length. (Owner)
2. Exciter, Position became Partials, Odd/even balance, and that became Even partials, the level of the even-numbered partials. At 100 every partial is at full loudness, and at 0 only the odd-numbered partials are left. (Owner)
3. The patches that had Position set now have Even partials at 100, so their sounds changed. No patch sat at 50, the one place where the two controls agree. (Proposed)
4. The word exciter left the page, with the Exciter section. (Owner)
5. Saved data that holds a pulse length takes its cutoff from it, and a saved Odd/even balance becomes an Even partials level. A saved Position or Overall decay is dropped. (Proposed)

### Size and Starting pitch

1. Size is consolidated into Starting pitch, and the Size slider goes. (Owner)
2. Every patch keeps its sound. Its lowest pitch is divided by its size, its low decay is multiplied by size to the power 0.7, and its high decay becomes 100 × (high decay / 100) to the power of size. The patches are stored to 8 figures. A check on 2026-12-04 rendered all 17 against their committed sound, and the largest difference was 1.3e-5 of the peak.
3. Nine patches hold a size other than 1. Four of them land outside a slider's range after the change.

| Patch | Value after the change | Slider's range today |
|---|---|---|
| Patch 1 | High decay 0.063 % | 1 to 400 % |
| Patch 2 | Starting pitch 16.9 Hz | 30 to 4000 Hz |
| Patch 3 | High decay 0.00017 % | 1 to 400 % |
| Tambourine | Starting pitch 6452 Hz | 30 to 4000 Hz |

4. Starting pitch widens to 15 to 8000 Hz, and the high decay slider widens to 0.0001 to 400 %, so those four patches sit inside their sliders. (Proposed)

### Sliders in one screen

1. On a desktop every slider fits its space with no scrolling. (Owner)
2. The sliders sit in six titled sections, in the order the sound is made. A slider's name is short because its section's title carries the rest, as in Timbre, Wavefold. Amp envelope holds a second title, Decay, over its two decay sliders. (Owner for the sections, their order and their sliders)

| Section | Sliders |
|---|---|
| Partials | Starting pitch, Number, Time spacing, Pitch spacing, Tilt, Even partials, Wave shape, Pulse width, Detune |
| Amp envelope | Attack style, Attack, Hold, and under Decay: Low partials, High partials |
| Pitch bend | Amount, Time |
| Timbre | Low-pass cutoff, Wavefold, FM amount |
| Sub oscillator (thump) | Level, Pitch, Decay |
| Repeats (Bounciness) | Number, Time, Speed-up, Fade, Pitch, Random |

3. The sections fill five columns in two bands. The first band holds Partials in three columns and Amp envelope in two. The second holds Pitch bend, Timbre and Sub oscillator (thump) in one column each, and Repeats (Bounciness) in two. (Owner)
    1. Partials reads as a series: where it starts, how many partials, and the gap between one and the next in time and in pitch. (Owner)
    2. Pulse width shows only while the wave shape is Pulse. Its place stays empty otherwise, so Detune does not move. (Owner for showing it, Proposed for the empty place)
    3. Overall decay is gone. It moved the two decay sliders along one curve, read "set by hand" on 15 of the 17 patches, and overwrote their decay when touched. Every patch holds its two decay times. (Owner)
    4. Tilt reads with its sign and "dB/partial", as in "+1.1 dB/partial". Its name was Loudness tilt, which did not fit beside that value at 1400 px. (Owner)
    5. Even partials is the level of the even-numbered partials, from 100 % down to 0 %. It replaced Odd/even balance, which ran the other way and only one way. (Owner)
    6. In the second band Pitch bend is a quarter of a column narrower and Sub oscillator (thump) a quarter wider, so that title and its On button fit one line. At 1400 px they are 132 px and 228 px wide, and every other column is 180 px. (Proposed, measured 2026-12-05)
4. Each slider is a name and a value on one line with the slider under it. Every slider in a band sits on a row line shared across the band. (Proposed)
5. The rows open up as the window gets taller, so the sliders use all the height between their title and the sequencer. The block stops growing at 552 px tall. (Proposed)
6. The Sound dropdown sits at the head of the sliders, where a title first stood, and names what they are changing. (Owner)
7. No line of explanation shows on a desktop. Each slider's full text is its tooltip, shown when the pointer rests on the slider. (Owner for no explanation line, Proposed for the tooltip)
8. Wave shape is a dropdown in the Partials section, in place of the row of seven buttons, at every window width. (Proposed)
9. The page is as tall as the window. The sequencer keeps its own height at the bottom, and the sliders have the rest. (Proposed)
10. The smallest window with no scrolling anywhere is 1400 × 755 px. The widest name and value together are 164 px, and a column is 168 px wide at 1400 px. (Measured 2026-12-04)

| Window | Column width | Share of their space the sliders use | Anything scrolls |
|---|---|---|---|
| 1400 × 755 | 168 px | 100 % | No |
| 1440 × 780 | 176 px | 100 % | No |
| 1512 × 790 | 190 px | 100 % | No |
| 1512 × 850, the owner's screen | 190 px | 100 % | No |
| 1728 × 900 | 234 px | 100 % | No |
| 1728 × 1000 | 234 px | 85 % | No |

11. Every narrower screen shows the same six sections, with the same titles, names and title line, in as many columns as fit. That is five at 1399 px, three at 1000 px, two on a phone and one under 352 px. These screens scroll and have no sequencer. (Owner for one layout on every screen, Proposed for the column counts)
12. No screen shows text under a slider. A phone has no pointer, so the tooltip text is not reachable there. (Proposed)
13. Alt and a click on a slider put it back. With no step picked it goes to the value its sound shipped with. With a step picked it goes to the lane sound's value, and the step no longer holds its own. The click can land anywhere on the slider, because a browser does not say whether it landed on the lever. (Owner for the reset, Proposed for the two values)

### Patch

1. The word is patch. The page said preset until 2026-12-05. The ten numbered sounds are "Patch 1" to "Patch 10", and the button reads "Reset patch". (Owner)
2. Data a browser saved under the old names is read as the new ones, so nobody's changes are lost. (Proposed)
3. A patch that has been edited has an asterisk after its name, as in "Patch 3*", in the editor's dropdown and in each lane's. It goes when the patch is back at the values it shipped with. A step's own values do not count. (Owner for the asterisk, Proposed for where it shows)

### Wording

1. The page uses synthesis language. Every label and line names what a control does to the sound, in the terms a synthesizer uses. No wording asks the reader to picture a physical object such as a bar. (Owner)
2. A name is not cut down until it is cryptic. (Owner)
3. "Ring time" becomes "decay" everywhere on the page, the picture's scale and the partial readout included. Decay is the usual word on synthesizers, and papers on modal synthesis say decay time, T60 or damping. (Owner asked, Proposed answer)
4. "Pitch drop" becomes "Pitch bend", because it goes both directions. (Owner)
5. Three section titles are the owner's: "Amp envelope", because it is the loudness envelope of each partial, "Repeats (Bounciness)" and "Sub oscillator (thump)". (Owner)
6. The other five section titles and the other new names in the first table are Proposed.
6. Two units are shortened. "dB per partial" is "dB" and "semitones" is "st". With "semitones" spelled out the widest name and value are 182 px, and the desktop width rises from 1400 px to 1470 px. (Proposed)
7. The page has no line of text at its top. The line that described the sound was deleted on 2026-12-05. (Owner)
8. The Hit button reads "Trigger", and its tick reads "Trigger again when a slider is let go". (Owner)
9. The patch names keep their words. (Proposed)

| Was | Section | Now |
|---|---|---|
| Contact time | Timbre | Low-pass cutoff |
| Hit position | Partials | Even partials, a different control |
| Lowest pitch | Partials | Starting pitch, renamed again on 2026-12-05 (Owner) |
| Number of partials | Partials | Number |
| Partial spacing | Partials | Pitch spacing |
| Loudness tilt | Partials | Tilt |
| Pulse width | Partials | Pulse width |
| Wood to metal | | Removed, see Sliders in one screen |
| Ring time, low partials | Amp envelope, Decay | Low partials |
| Ring time, high partials | Amp envelope, Decay | High partials |
| Twin partials | Partials | Detune |
| FM between partials | Timbre | FM amount |
| Fold | Timbre | Wavefold |
| Pitch drop | Pitch bend | Amount |
| Pitch drop time | Pitch bend | Time |
| Bounces | Repeats (Bounciness) | Number |
| Bounce gap | Repeats (Bounciness) | Time |
| Bounce speed-up | Repeats (Bounciness) | Speed-up |
| Bounce fade | Repeats (Bounciness) | Fade |
| Bounce pitch | Repeats (Bounciness) | Pitch |
| Bounce scatter | Repeats (Bounciness) | Random |
| Stagger | Partials | Time spacing |
| Swell | Amp envelope | Attack |
| Hold | Amp envelope | Hold |
| Thump | Sub oscillator (thump) | Level |
| Thump pitch | Sub oscillator (thump) | Pitch |
| Thump ring time | Sub oscillator (thump) | Decay |
| Size | | Removed, see Size and Starting pitch |

| Section | Slider | Hover text |
|---|---|---|
| Partials | Starting pitch | The pitch of the first partial. The other partials are spaced upward from it. |
| Partials | Number | The number of partials in the bank. |
| Partials | Time spacing | Each partial starts this long after the one below it. At 0 they all start together. |
| Partials | Pitch spacing | How far apart in pitch the partials are. At 0 they are harmonic, at 1, 2, 3 and 4 times the starting pitch. At 100 they are stretched to 1, 2.76, 5.40 and 8.93 times. Past 100 they are further apart. |
| Partials | Tilt | How many dB louder each partial is than the one below it. Above 0 the high partials are the loudest. Below 0 the low partials are. |
| Partials | Even partials | The loudness of the even-numbered partials. At 100 every partial is at full loudness. At 0 only the odd-numbered partials are left. |
| Partials | Wave shape | The wave each partial is built from. |
| Partials | Pulse width | The share of each cycle the pulse spends high. 50 is a square wave. It shows only while the wave shape is Pulse. |
| Partials | Detune | Adds a copy of each partial, detuned up by this much. A small detune makes the loudness beat. A large one is heard as a second pitch. |
| Amp envelope | Attack style | How the partials are set going. A strike sets them going at once. A blow, a bow and a scrape keep at it for a quarter of a second longer than Hold says. A blow and a bow pull every partial onto a harmonic of the first for as long as they last, and each partial goes back to its own pitch after. A blow comes in from below its pitch with a puff of breath, a bow has a vibrato, and a scrape is a run of small knocks. |
| Amp envelope | Attack | Each partial fades in over this time. A blow, a bow and a scrape take a little longer to come on. |
| Amp envelope | Hold | Each partial stays at full loudness this long before its decay starts. A blow, a bow or a scrape lasts a quarter of a second longer than this. |
| Amp envelope, Decay | Low partials | The decay time of the lowest partials. Decay time is how long a partial takes to fade by 60 dB. The high partials' decay is a share of this one, so this slider lengthens or shortens every partial. |
| Amp envelope, Decay | High partials | The decay time of a partial at 5 kHz, as a percentage of the low decay time. Past 100, high partials take longer to fade than low ones. No partial takes longer than 20 s. |
| Pitch bend | Amount | Every partial starts this many semitones from its pitch and moves to it. Above 0 it starts higher and falls. Below 0 it starts lower and rises. |
| Pitch bend | Time | How long the move to the partial's pitch takes. |
| Timbre | Low-pass cutoff | A low-pass filter on the summed partials. They are 6 dB down at this frequency and almost silent above twice it. The sub oscillator is not filtered. |
| Timbre | Wavefold | Amplifies the wave up to 8 times and reflects any part that passes full level. This adds new partials. It acts on the sub oscillator too. |
| Timbre | FM amount | Each partial modulates the frequency of the partial above it. Higher values add more sidebands. |
| Sub oscillator (thump) | Level | How loud the sub oscillator is. At 100 its peak is five times the partials' peak. |
| Sub oscillator (thump) | Pitch | The pitch of the sub oscillator. |
| Sub oscillator (thump) | Decay | How long the sub oscillator takes to fade by 60 dB. |
| Repeats (Bounciness) | Number | How many more times the sound is triggered after the first. |
| Repeats (Bounciness) | Time | The time from the first trigger to the first repeat. |
| Repeats (Bounciness) | Speed-up | How much shorter each gap is than the one before. At 0 the repeats are evenly spaced. |
| Repeats (Bounciness) | Fade | How much quieter each repeat is than the one before. At 0 they are all as loud as the first. |
| Repeats (Bounciness) | Pitch | How many semitones higher each repeat is than the one before. Below 0, each is lower. |
| Repeats (Bounciness) | Random | Changes the time, loudness and pitch of each repeat by a random amount. |
| Sub oscillator (thump) | On or Off | Turns the sub oscillator on or off. While it is off the sound has no sub oscillator, and these sliders keep their values. |
| Repeats (Bounciness) | On or Off | Turns the repeats on or off. While they are off the sound is triggered once, and these sliders keep their values. |
| Repeats (Bounciness) | Quantize | Holds the repeat time to a length tied to the BPM: a beat split in 3, 5, 6, 7, 8, 12 or 16, or a gap of 1 to 8 steps. Most of these set the repeats against the pattern's beat. |

### Saving

1. The browser's own storage holds the saved state, under one key. It stays on that browser and that device, so the friend's changes are the friend's own. (Proposed)
2. Only patches that have been changed are stored. An untouched patch follows the values in the latest push. (Proposed)
3. The stored data carries a version number. Data the page cannot read is dropped, the reason goes to the console, and the page opens as a first visit. (Proposed)
4. A browser that refuses storage still runs the page. The page shows one line that says changes are not being saved. (Proposed)

### Sound engine

All Proposed.

1. The engine in `web/engine.js` makes every sound live on the audio thread, a few milliseconds at a time. It holds the step clock, one voice for each lane and one for the Trigger button.
2. Steps are counted in samples on the audio thread, so the tempo does not drift and a busy page cannot make a step late. A step lasts 60 / BPM / 4 seconds.
3. `web/synth.js` holds one set of formulas and runs them two ways. `render()` works a whole sound out at once, on a second thread. A `Voice` makes the same sound live. `tools/check_web_synth.py` holds the two equal for every patch and every slider end.
    1. The whole sound gives the Waveform picture and three levels that only the whole sound has: the partials' peak, which sizes the sub oscillator, the peak before the wavefold, and the output level.
    2. A live sound uses the levels it had until the new ones are worked out. That takes a frame or two for most sounds and about 1.3 s for Patch 10. Until they arrive the voice is held inside the two limits every finished sound obeys, a peak of 0.8 and a loudest 50 ms of 0.16, and the wavefold is driven against the largest sample met so far. Without the hold, Wavefold moved from 0 to 100 on Patch 10 played 11 dB too loud. The hold reads the last 50 ms, so the 50 ms after a sudden rise can pass up to 3.5 dB over.
    3. Repeats that are not tuned apart share one copy of their partials until a value changes. After a change each repeat carries its own, so that its waves carry on unbroken.
    4. In node on this Mac one voice takes at most 13 % of real time in steady playback (Patch 10), and 40 % at worst while a slider moves (Patch 7).
    5. A browser that cannot start the engine on the audio thread runs it on the page, and says so in the console.
    6. `levelsOf()` gives each part's loudness over time for the Waveform picture's colours. `tools/check_web_synth.py` holds it within 2 % of the sound itself.
4. Every sound is levelled to the same loudness with its peak at 0.8 of full scale. Three hits landing together can reach 2.4, so the sum of the lanes and the Trigger button passes through a soft limiter. It leaves a level up to 0.8 untouched and bends anything louder toward 1.

### Attack style

1. Attack style is a dropdown at the head of Amp envelope. It offers Strike, Blow, Bow and Scrape, and every patch ships on Strike. (Owner for the control and for strike, blow and bow, 2026-12-09. Proposed for Scrape and for its place.)
2. A strike is the sound as it was before the control. `tools/check_web_synth.py` still holds it equal to `tools/render_examples.py`.
3. A blow, a bow and a scrape keep the partials going. They are held a quarter of a second longer than Hold says, and they come on a little slower than Attack says: 70 ms for a blow, 90 ms for a bow and 5 ms for a scrape. A sound is still triggered once and plays whole, so the one-shot rule stands. (Proposed)
4. A blow and a bow drive every partial in step with the first. For as long as the touch lasts each partial sits on the nearest harmonic of the first partial, so the sound is one steady pitched tone. When the touch lifts, each partial glides back to its own pitch in about 50 ms and rings out. (Proposed)
5. Each style shapes the sound in its own way for as long as it lasts, inside the same oscillators. (Proposed)

| Style | What it does |
|---|---|
| Blow | The pitch comes in 35 cents flat and rises, then wanders by a few cents. A puff of breath and air sounds at the start and almost none after. The loudness drifts about 5 times a second. |
| Bow | The pitch has a vibrato of 9 cents at 5.5 Hz. The sound surges once for each cycle of the first partial, in step with the partials, and a short scratch sounds at the start. |
| Scrape | The sound comes in short knocks, ragged in size and timing, slow at the ends of the stroke and up to about 110 a second in the middle. The partials keep their own pitches and no hiss is added. |

6. The first build of these styles held the strike's partials and laid hiss over them. The owner heard that as noise superimposed, on 2026-12-09, and the styles were rebuilt as above. On a bar's six partials, 93 % of a bowed sound now sits on harmonics of the first partial while it is held, where the first build had 33 %.
7. The bow is an imitation. The friction loop in `rub()` of `tools/render_examples.py` is not in the page, so pressing harder or moving faster has no control here.
8. Many small hits has no entry in the dropdown. Repeats with Random already makes that sound, and a second control for it would give one sound two owners. (Proposed)
9. A step can hold its own attack style, and Randomize picks one at random, as both do for the wave shape.
10. The numbers were set by measurement. No one had heard the rebuilt styles when this was written.

### Export

1. The page has two buttons that save a sound file, Export one-shot and Export loop. (Owner, 2026-12-09)
2. Export one-shot saves what the Trigger button plays, the shown sound or the picked step, as the whole sound in the Waveform picture. It sits after Reset patch in the row that names the sound, since it saves that sound. It first sat beside the Waveform title in small type, and the owner could not find it there. (Proposed for the place)
3. Export loop saves one bar of the 16 steps at the current BPM, through the soft limiter. It sits after BPM in the sequencer's top row. (Proposed)
4. The loop's tail wraps to its start. The engine plays two bars off the clock and the file is the second, so the file is exactly one bar long and opens with the sounds still ringing from the bar before. (Owner, 2026-12-09)
5. Export loop is not greyed out while no step is on. The page is an interface and sound demo, and the owner ruled the guard out. (Owner, 2026-12-09)
6. Both files are mono WAV at 44.1 kHz and 16 bits, as `tools/render_examples.py` writes them. A one-shot is named after its patch, as in `patch-10.wav`, and a loop after its tempo, as in `cmy-decoy-loop-120bpm.wav`. (Proposed)
7. A button is greyed out while its file is made. `web/export.js` holds the WAV bytes and the two-bar run.

### Not included

The owner named none of these, so the sequencer has none of them.

1. Accent, swing and CHOKE.
2. A volume or mute per lane.
3. A pattern length other than 16, or more than one pattern.
4. A sequencer on the phone. Before holding it off, the owner chose a button that flips between a sounds side and a sequencer side, with only Play, BPM and the three lanes on the sequencer side.

## Recommended Next Steps

1. Two checks cover the build. Both open no window and play no sound.

| Check | What it covers |
|---|---|
| `python3 tools/check_web_synth.py` | The synth against `tools/render_examples.py`, every slider at both ends, and all 17 patches |
| `python3 tools/check_web_page.py` | The page in headless Chrome: one screen with no scrolling at four window sizes, the wording, saving across a reload, picking a step, Play and Stop, the sequencer's output on an offline clock, the two On buttons, the partials' colours in both pictures, alt-click, the playhead, the asterisk on an edited patch, the lane inks, the shown sound being worked out ahead of the pattern's, the Attack style dropdown, and the two Export buttons' files |

2. The owner's ear and eye have not judged the build. The checks measure timing and levels, and they do not say how the pattern sounds.
3. A push to `main` puts the build on the live page the friend tests.
4. The Waveform picture crowds its time labels when the picture is narrow. That was so before this build and is unchanged.
5. `SPEC.md` section 10 and its open question 8 concern the instrument's own sequencer on the CMY hardware. This page's sequencer does not settle them.
