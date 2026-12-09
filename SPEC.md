# CMY Natural Sounds Spec

## 1. Status

| Field | Value |
|---|---|
| Stage | Brainstorm recorded as a spec. No firmware is built. |
| Date | 2026-12-04 |
| Name | "CMY Natural Sounds" is a working title. The instrument has no name yet. |
| Source | Owner brainstorm session, 2026-12-04 |
| Host hardware | CMY (DrumSynthV3), unchanged |

Each item below carries one of four marks.

| Mark | Meaning |
|---|---|
| Owner | The owner said it. |
| Proposed | Suggested in the session. The owner has not ruled on it. |
| Measured | Read from a built image or an installed tool. |
| Read | Taken from a published source listed in section 11. |

## 2. Goal

1. A second instrument on the CMY hardware, reached by firmware only. (Owner)
2. Each voice starts at a synthesized natural sound that is meant to sound very authentic. (Owner)
3. The parameters reach those sounds and can stray far away from them. (Owner)

## 3. Owner decisions, 2026-12-04

| # | Decision |
|---|---|
| 1 | Every sound is synthesized. The instrument plays no samples. |
| 2 | The instrument ships as its own firmware image. |
| 3 | It has its own faceplate and presents as a different instrument. |
| 4 | It may drop drums entirely. |
| 5 | Each of the three voices is a theme of materials (section 6). |
| 6 | CMYMini is dead for now. No sellable variant shapes this spec. |

## 4. Hardware

The hardware is fixed. Source is `DrumSynthV3/CLAUDE.md` and `firmware/DrumSynthV3/knobs.h`.

| Part | Value |
|---|---|
| Processor | Teensy 4.0 |
| Audio out | PCM5102A stereo DAC, headphone amp, line out |
| Audio in | None |
| Rotary pots | 25. Six for D1, six for D2, five for D3, five for the FX BUS, MASTER VOLUME, CHOKE (center detent), MASTER FILTER (center detent). |
| Slide pots | 3, one VOICE slider per voice |
| Buttons | 24. Sixteen steps, three drum select, three chroma, ACCENT, PLAY. |
| LEDs | 23 RGB |
| Encoder | One, with push switch |
| Display | 128 x 64 OLED |
| MIDI | TRS in, USB |
| Sync | Analog in and out |
| Storage | No SD card. 1080 bytes of EEPROM. |

## 5. Memory

Measured on the CMY image built 2026-11-29, with `teensy_size` and Teensy core 1.60.0.

| Memory | Size | Used by CMY | Free |
|---|---|---|---|
| Program flash | 1984 KB | 270 KB | 1,761,284 bytes |
| RAM1 | 512 KB | 429 KB | 73 KB (stack) |
| RAM2 | 512 KB | 319 KB | 205 KB |
| EEPROM | 1080 bytes | 999 bytes | 81 bytes |

1. An object's table of partials takes a few hundred bytes, so flash is no limit for this design. (Proposed)
2. The CPU cost of three voices is unmeasured.

## 6. Voices

| Theme | Mark | Notes |
|---|---|---|
| Wood / rock | Owner | |
| Metal / ceramic / glass | Owner | |
| Other | Owner | The owner named squeaks and was not sure what else. |

1. No theme is assigned to D1, D2 or D3 yet.
2. Proposed content for the third theme is soft, stretched and hollow things, such as rubber, skin, cardboard and plastic. Their pitch comes from tension or trapped air. The other two themes get pitch from stiffness.
3. Proposed place for squeaks is the touch (section 7.3). A squeak is a way of touching, and it works on every material.
4. Air and water (a drip, a cork pop, blowing across a bottle top) form a possible fourth family with no voice. (Proposed)

## 7. Sound model

### 7.1 Structure

A touch feeds an object. The touch puts energy in. The object rings. (Proposed, after sources 2 and 5 in section 11)

| Kind | Energy | Synthesis |
|---|---|---|
| Struck or plucked | Goes in once. The object rings and dies away. | A short contact pulse into a bank of ringing filters, one per partial. A string uses a delay loop. |
| Rubbed | Goes in for as long as the rub lasts. The surface sticks and slips over and over. | A stick-slip friction model that drives the same bank of ringing filters. |

### 7.2 Object controls

| Control | Effect |
|---|---|
| Size | Scales every partial together, from a thimble to a water tank. |
| Ring time | How fast the sound dies, and how much faster the high partials die. Read: this is one of the two cues listeners use to tell wood, metal and glass apart. |
| Partial spacing | Which partials the object has. Read: this is the other cue. |
| Object blend | The VOICE slider blends between two objects' tables. The points in between are objects that do not exist. Superseded on 2026-12-06 by section 16.2. |

### 7.3 Touches

| Touch | Synthesis | Mark |
|---|---|---|
| One hit | One contact pulse. A hard, light hit makes a short pulse and a bright sound. | Read |
| Many small hits | Random small hits at a set rate (coins, keys, gravel). | Read |
| Scrape | A stream of tiny hits whose rate follows the speed of the stroke. | Read |
| Rub | Stick-slip friction (squeaks, a wet finger on a glass rim). | Read |

A rubbed sound lasts as long as the step tells it to. DECAY would become the length of the stroke. (Proposed)

The web page has an Attack style control with Strike, Blow, Bow and Scrape. Blow is a touch this table does not list. On the page a sound's length comes from its Hold slider and not from the step. `grill-sequencer.md` records it under Attack style. (Owner for the control, 2026-12-09)

### 7.4 Example sounds

| Theme | One hit | Many small hits | Scrape | Rub |
|---|---|---|---|---|
| Wood / rock | 2x4 on a 2x4, stick on the snare rim (not a rim shot), ruler twang | Gravel poured, pencils dropped | Stone dragged on stone | Chair leg on a floor |
| Metal / ceramic / glass | Bottle flick, mug tap | Coins, keys | Fork across a plate | Wet finger on a glass rim |
| Soft / stretched / hollow | Cardboard box, rubber band pluck, plucked string | Rain on a tent | Fingernail down a balloon | Balloon rub, sneaker squeak |

1. The owner named the bottle tink, the plucked string, the stick on the rim, the balloon rub, squeaks, and the 2x4 on a 2x4.
2. The owner called these proposed examples great: wine-glass tone, plucked string, cardboard box, rubber band, scrape, ruler twang, coins, sneakers.
3. The rest are proposed.

## 8. A 2x4 on a 2x4

1. Both boards ring, and a contact joins them. Read: this is the basic pattern for solid-contact sounds in source 2.
2. A 2x4 is a bar that is free at both ends. Its partials sit at the ratios 1, 2.76, 5.40 and 8.93.
3. Length sets the pitch. A half-metre offcut has its lowest partial near 700 Hz, and an 8-foot stud near 30 Hz. This is an estimate from textbook softwood stiffness.
4. The partials die within tens of milliseconds, and the high ones die first.
5. Loose boards chatter, so one or two tiny re-bounces follow the hit.

## 9. Authenticity method

All of this is proposed.

1. A struck object's identity sits in a table that lists each partial's pitch, ring time and loudness.
2. The table can be measured from a phone recording of the real object and stored as numbers. The instrument still synthesizes the sound.
3. The touch carries the rest of the realism, through how hard the striker is and where it lands.

## 10. Carried over from CMY

These are assumed and not decided.

1. The 16 or 32 step sequencer, accent, swing and CHOKE.
2. Chroma mode, which plays a voice as a pitched line.
3. The FX BUS and the master chain.
4. The USB updater.
5. A saved slot stores raw pot positions, so this image needs its own mark in the slot header to keep it from loading CMY slots.

## 11. Research basis

| # | Source | What it gives |
|---|---|---|
| 1 | Aramaki, Besson, Kronland-Martinet, Ystad, "Controlling the Perceived Material in an Impact Sound Synthesizer", IEEE TASLP 19(2), 2011. http://www.lma.cnrs-mrs.fr/~kronland/Categorization/Aramaki_IEEE2011.pdf | Material is heard through damping and spectral content. An impact synthesizer morphs between wood, metal and glass. Wood and glass die faster than metal. |
| 2 | Baldan, Delle Monache, Rocchesso, "The Sound Design Toolkit", SoftwareX 6, 2017. https://air.iuav.it/retrieve/handle/11578/271549/65585/1-s2.0-S2352711017300195-main.pdf | Two resonators joined by a contact. Rolling, crumpling and scraping are ways of driving one impact model. Friction is a second low-level model. No samples. |
| 3 | Rocchesso, "Physically-based sound models of everyday sounds". https://dael.euracoustics.org/confs/acoustics2008/data/fa2005-budapest/paper/792-0.pdf | Sliding and squeaking built on the same impact and friction models. |
| 4 | Cook, Sonification Handbook chapter 9, and the STK `Shakers` class. https://sonification.de/handbook/download/TheSonificationHandbook-chapter9.pdf and https://github.com/thestk/stk/blob/master/include/Shakers.h | Sounds made of many small collisions (coins, ice cubes, water drops) at very low cost. |
| 5 | Mutable Instruments Elements. https://mutable-instruments.net/modules/elements/open_source/ and https://github.com/pichenettes/eurorack | A shipped instrument with a 64-filter resonator that is bowed, blown or struck. The firmware is MIT licensed. |

## 12. Open questions

1. What is the instrument's name?
2. What does the third theme hold?
3. Are squeaks a theme, or a touch that every voice has?
4. Which theme goes on D1, D2 and D3?
5. Which three objects sit on each VOICE slider? Answered on 2026-12-06. The slider fades through the wave shapes (section 16.2).
6. What does each knob do?
7. How does a rub take its length from a step?
8. Does the sequencer carry over unchanged?
9. How many partials per voice fit in the CPU?
10. How real does a synthesized 2x4 sound next to a recording?
11. Can the friction model make a balloon?
12. Is the Elements code used as a base, or only as a reference?

## 13. Tests

All of these are proposed.

| Tests | Experiment |
|---|---|
| Section 7 as a whole | Render example sounds on the Mac and listen (section 14). |
| Section 9 | Record one bottle flick on a phone, measure its partials, resynthesize it, and play both. |
| Open question 9 | Read the CPU usage print on the bench unit with a test build. |

## 14. Example renders

`python3 tools/render_examples.py` writes 72 WAV files to `renders/`. The folder is not tracked. The script needs Python 3 and numpy.

Each of the 18 sounds below is rendered four times. A file with no suffix builds every partial from a sine wave. Files ending `_square`, `_saw` and `_triangle` are made the same way with that wave in place of the sine. The touches, the tables of partials and the random hits are identical across the four.

| Field | Value |
|---|---|
| What it is | A model on the Mac of the sound model in section 7. It is not firmware. |
| Struck sounds | A contact pulse into a table of partials. A harder hit makes a shorter pulse. |
| Rubbed sounds | A stick-slip friction loop that drives the same kind of table. |
| Partial tables | Estimates from the physics of each object. None is measured from a recording. |
| Checked | By measurement (level, pitch, spectrum). The owner heard the 18 sine files on 2026-12-04 and called them all fabulous. The square, saw and triangle files had not been heard when this was written. |
| Wave shapes in firmware | A ringing filter can only ring as a sine. The square, saw and triangle versions would need one oscillator with its own fade per partial. |

| File | Theme | Touch | Content |
|---|---|---|---|
| `01_2x4_on_2x4` | Wood / rock | One hit | Three hits, soft to hard |
| `02_stick_on_rim` | Wood / rock | One hit | Three ticks, soft to hard |
| `03_ruler_twang` | Wood / rock | One hit | A long and a short overhang |
| `04_pebble_clack` | Wood / rock | One hit | Three clacks, soft to hard |
| `05_scrape_along_2x4` | Wood / rock | Scrape | Two strokes |
| `06_bottle_flick` | Metal / ceramic / glass | One hit | Three flicks, soft to hard |
| `07_mug_tap` | Metal / ceramic / glass | One hit | Three taps at different places on the mug |
| `08_coins` | Metal / ceramic / glass | Many small hits | Coins dropped on a table |
| `09_wet_finger_on_glass_rim` | Metal / ceramic / glass | Rub | The finger lifts and the glass rings on |
| `10_cardboard_box` | Soft / stretched / hollow | One hit | Three thumps, soft to hard |
| `11_rubber_band` | Soft / stretched / hollow | One hit | Three plucks, soft to hard |
| `12_plucked_string` | Soft / stretched / hollow | One hit | Three notes |
| `13_balloon_rub` | Soft / stretched / hollow | Rub | Two strokes |
| `14_sneaker_squeak` | Soft / stretched / hollow | Rub | Two squeaks |
| `15_size_sweep_bottle` | Straying | One hit | One bottle flick, from a thimble to a water tank |
| `16_material_morph_wood_to_metal` | Straying | One hit | One bar. Only the ring time changes. |
| `17_touch_sweep_on_bottle` | Straying | All four | One bottle, hit, showered, scraped, rubbed |
| `18_groove` | All three | Mixed | Four bars at 110 BPM. The bottle grows over bars 3 and 4. |

## 15. Other directions considered

The session scored 25 directions. These ranked highest beside this one.

| Direction | What it is |
|---|---|
| Chip-sound voices | Pulse, triangle and shift-register noise, as in 1980s consoles. |
| Wavetable voices | Each voice scans single-cycle tables held in flash. |
| Tuned resonator FX BUS engine | A sixth FX BUS engine for the present CMY. Drums ring a bank of resonators tuned to a chord. |
| Step buttons as harmonics | The 16 buttons become the 16 harmonics of a voice. |

## 16. Panel controls

From a session with the owner on 2026-12-06. The session is unfinished. The three sliders are the only controls assigned.

### 16.1 Kept from the CMY

The owner keeps the FX BUS, the MASTER FILTER and CHOKE. (Owner)

### 16.2 The sliders

1. The panel has no printed label on its controls. (Owner)
2. Each voice's slider fades through the wave shapes. (Owner)
3. The shapes run Sine, Octave stack, Saw, Pulse, Noise band, from the bottom of the travel to the top. (Owner)
4. Triangle and Square have no place of their own on the slider. (Owner)
5. The Pulse stretch slides through the pulse's duty cycle, which the web page calls Pulse width. (Owner)
6. No knob is assigned. (Owner)
7. The five stretches are equal, and the pulse runs from wide to narrow so that the sound gets brighter all the way up. (Proposed)

| Travel | What happens |
|---|---|
| 0 to 20 % | Sine fades to Octave stack |
| 20 to 40 % | Octave stack fades to Saw |
| 40 to 60 % | Saw fades to Pulse at 50 % width |
| 60 to 80 % | Pulse narrows from 50 % to 2 % |
| 80 to 100 % | Narrow pulse fades to Noise band |

### 16.3 What the web synth says about the fade

From `web/synth.js`.

1. Sine, Octave stack, Saw and Pulse are each a list of harmonic strengths drawn into one cycle (`HARMONICS`, `waveTable`). A position between two shapes can use a weighted mix of their lists. Each partial still runs one oscillator, and the two shapes share one phase.
2. Noise band is hiss narrowed around the partial's pitch (`noiseBand`), with no cycle to mix. A fade into it runs the partial's wave and its hiss together for that stretch.
3. Pulse at 50 % width is the Square wave, so Square is still reachable.
4. Triangle is not reachable. Patch 1 and Patch 2 use it, so they will sound different.
5. The slider holds Wave shape and Pulse width. 24 of the page's 26 sliders are left.
6. A patch holds its own wave shape today. The slider's position would replace it.

### 16.4 Findings on the kept controls

From `DrumSynthV3/firmware/DrumSynthV3/knobs.h`.

1. The three FX BUS sends feed whichever engine is chosen, so the FX BUS does not depend on what the voices are.
2. CHOKE multiplies each voice's decay, from ×0.10 at full left to ×2 at full right. The new sound has several lengths, in Amp envelope Decay, Sub oscillator Decay and the Repeats.
3. The MASTER FILTER's high-pass side starts at 55 Hz, set under the CMY kit's lowest note at 73.42 Hz. The new Starting pitch reaches 15 Hz and the sub oscillator 30 Hz.

### 16.5 Open

1. What does each knob do? This is open question 6 in section 12.
2. How is a voice's patch chosen?
3. Which lengths does CHOKE scale?
4. Does the MASTER FILTER's high-pass start move below 55 Hz?
5. Does each shape get a flat stretch of travel, as the CMY's three voices do?
