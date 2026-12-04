# Concentration + Situation Awareness study

A web app for a one-session (~20 min) experiment. Each participant starts with a short
survey, then does a practice matching game, an exercise or standing-rest period (5 min), two themed
Concentration boards with another exercise/rest period (1 min) in between, a short break, then situation-awareness
(SA) questions about both boards. Several computers can run sessions in parallel against one
server on the local network. No external network calls are made at runtime.

Stack: SvelteKit + TypeScript (Vite), SvelteKit server endpoints, SQLite
(better-sqlite3), and Docker Compose.

---

## 1. Setup

### Docker (recommended for data collection)

```bash
cp .env.example .env           # set ADMIN_PASSWORD (and PORT if not 3000)
docker compose build
docker compose run --rm app npm run schedule -- --seed 12345   # once, see §3
docker compose up -d
```

Open `http://<server-ip>:3000/run` on each participant computer and log in with the study password
(`RUN_PASSWORD`, or the admin password); the laptop stays logged in for a week. The front page `/`
is the public landing page with the sign-up links (see *Front page and sign-ups* below).

| Env var          | Default (Docker)   | Meaning                                                    |
| ---------------- | ------------------ | ---------------------------------------------------------- |
| `PORT`           | `3000`             | HTTP port                                                  |
| `ADMIN_PASSWORD` | (required)         | Password for `/admin`; admin is disabled if unset          |
| `RUN_PASSWORD`   | (optional)         | Study-laptop password for `/run`, for helpers without admin. The admin password works there too. Without either, `/run` is open (local development only) |
| `DATA_DIR`       | `/data`            | SQLite DB (`experiment.db`) and `schedule.csv`             |
| `CONFIG_PATH`    | `/app/config.json` | Experiment config                                          |
| `ASSETS_DIR`     | `/app/assets`      | Theme folders and `layouts.json`                           |
| `SCHEDULE_PATH`  | `$DATA_DIR/schedule.csv` | Override the schedule location                       |
| `DEV_TIMERS`     | `0`                | `1` forces the card preview to 5 s (for testing)           |
| `REMOTE_SECRET`  | (`ADMIN_PASSWORD`) | Signs remote participants' links (optional)                |

`docker-compose.yml` bind-mounts `./data`, `./config.json` and `./assets`, so you can
edit config and images on the host without rebuilding. Restart the container after
changing them (`docker compose restart`), because config is loaded once at startup.

### Local development

```bash
npm install
npm run schedule -- --seed 12345
DEV_TIMERS=1 ADMIN_PASSWORD=dev npm run dev      # http://localhost:5173
npm test                                          # unit tests
npm run check                                     # type check
npm run validate                                  # check config/manifests/images/layouts
```

Outside Docker the defaults are `./config.json`, `./assets` and `./data`.

---

### Front page and sign-ups

`/` is a public page for recruits: the study title, a short description, sign-up buttons and the
contact email. Edit it on the admin page under **Front page & sign-up links** (with a live preview);
it is saved to `DATA_DIR/landing.json`, so a new round only needs new links, not a code change.
Links must be `https://` (e.g. one Google Calendar booking page per seat). Remove every link to close
sign-ups; the page then shows the "no links" message.

## 2. Config (`config.json`)

Nothing about conditions or themes is hardcoded. Everything comes from here and from the
theme manifests.

| Key | Meaning |
| --- | --- |
| `conditions` | e.g. `["rest", "elevated_hr"]` |
| `theme_orders` | Board A/B theme pairs, e.g. `[["mit","transport"],["transport","mit"]]` |
| `board` / `practice_board` | `{rows, cols}`; the practice board also names its `theme` |
| `preview_s`, `mismatch_flip_ms` | Face-up preview length (currently 10 s); delay before a mismatch flips back |
| `board_time_limit_s` | Seconds of play allowed on each matching board (practice, A and B), counted from when the cards flip face down. Currently 90. The clock is hidden; only the last 5 seconds count down in the top-right corner. When it runs out the board ends ("Time's up!") and the session moves on. `0` or omitted = no limit. Fast timers do not shorten it |
| `interval_timer_s` | Countdown on the exercise/rest screens: `{"interval1": 300, "interval2": 60}` (5:00 before Game A, 1:00 before Game B), the same in both conditions. The facilitator can still continue early. `0` or omitted = no countdown. Fast timers shorten both to 10 s |
| `rpe_conditions` | Conditions that record RPE at the end of each bout (currently `["elevated_hr"]`; the rest group is not asked). Omit to ask every condition |
| `max_participants` | Default N for the schedule |
| `sa_questions` | Question types. Currently `objects`, `color`, `side_by_side`; add `orientation` back to ask it |
| `sa_random_per_theme` | Random single-item questions per theme after the objects grid, not counting the fixed `sa_side_by_side` ones (currently 2, i.e. 2 color questions; 20 questions in total, see §6). Remove it to ask every type about every object |
| `sa_side_by_side` | Side-by-side questions asked of **every** participant, per theme: `{"transport": ["plane", "helicopter", "rocket"], "mit": ["beaver", "muddy_charles", "apollo_capsule"]}`. Each must be a seen object with a variant. They are mixed in random order with the random questions, which never use these objects |
| `sa_foils_per_theme` | Foils shown in the objects grid (a random subset per participant; currently 4, so the grid is 8 + 4 = 12). Remove it to show every foil |
| `confidence_scale`, `confidence_labels` | e.g. 4 and the two end labels. `0` turns the confidence rating off |
| `colors` | The 4 colors: `{id, label, hex}` |
| `orientations` | The 4 orientations: `{id, label, rotate_deg}`. `rotate_deg` is applied to the image as drawn. Every object is currently `up` (unrotated) |
| `condition_text` | Per condition: the `interval1` / `interval2` screen title and body |
| `oral_sa_questions` | At most 2 (currently the facilitator's hat and the sticky note). Environment SA questions asked aloud by the facilitator after the on-screen questions: `{id, prompt, options: [{id, label}]}`. `options` are the choices the facilitator reads out. There is no answer key: the facilitator marks each answer correct or incorrect against what was really there that session (e.g. that day's hat) |
| `sa_level2_questions` | Level 2 questions per theme id, asked after that theme's Level 1 questions in the order listed. `{id, kind: "color_pair", prompt, cue, answer}` (cue and answer are seen object ids of the same color) or `{id, kind: "count", prompt, options: [{id, label}], answer}` |
| `sa_level2_neutral_hex` | The single color all color-pair options are drawn in (default `#8c8c8c`) |

---

## 3. Schedule generation

```bash
npm run schedule -- --seed 12345          # N defaults to max_participants
npm run schedule -- --seed 12345 --n 32 --out data/schedule.csv --force
```

This creates IDs `P01..PNN` and block-randomizes them to the condition × theme-order cells.
Each consecutive block of 4 IDs contains all 4 cells, so with 30 participants the cells get
8/8/7/7. It writes `pid, condition, board_a_theme, board_b_theme, seed`, prints the cell
counts, and refuses to overwrite an existing schedule without `--force`. If you omit
`--seed`, a random seed is chosen and recorded in the file.

The server reads the schedule when a participant ID is first opened. IDs not in the
schedule are rejected.

**Adding and removing participants.** On the admin page, under *Schedule*, enter a number
(tick **Remote (RP)** for remote participants) and click **Add to schedule**, or create one at a
time from the study start page (`/run`, *New participant*). New IDs continue after the last one
and are appended to `schedule.csv`; nobody already in the schedule changes. Each new ID goes to the
condition × theme-order group with the fewest participants, so the groups stay within 1 of each
other. Participants who haven't started can be removed (one by one, or **Remove all not started**)
or switched between remote and in person. You can start with an empty schedule and add as you go.

### Remote participants (RP)

A remote participant takes part from their own computer while the facilitator watches from
another one and talks to them over Zoom or the phone. In-person sessions work exactly as before.

1. Add them as **Remote (RP)** (admin *Schedule*, or `/run` → *New participant*). Their session
   gets the `RP` tag.
2. **Copy link** and send it. The link (`/run?pid=…&key=…`) opens only that participant's session
   and needs no study password. It is signed with `ADMIN_PASSWORD` (or `REMOTE_SECRET` if set), so
   changing that password invalidates links already sent.
3. Open their **Console** (`/admin/remote/<pid>`, admin login). It shows the phase, board / question
   progress and their live heart rate, and has the buttons the Ctrl+Shift+F shortcut gives on a study
   laptop: start the baseline, end practice, start the exercise/rest timer, record RPE (peak HR is
   prefilled from the strap), continue, start the questions.
4. On the sensor-fit screen they click **Connect heart-rate strap** and pick their strap; readings
   are saved under their pid like the admin page's straps. This needs Chrome or Edge on a computer
   (or Chrome on Android); iPhones and iPads have no Web Bluetooth.

Remote sessions get no environment (oral) SA questions. A participant's browser can't use the
facilitator shortcut or advance facilitator phases; only the console (or a logged-in study laptop)
can. Adding or removing the `RP` tag in *Edit* switches a session until it has answered questions.

---

## 4. Themes and images

Each theme is a folder `assets/themes/<theme>/` containing a `manifest.json` and its
images. The MIT and transport themes each have 8 board objects and 8 foils.

```jsonc
{
  "theme": "mit",
  "objects": [
    {
      "id": "great_dome", "label": "Great Dome",       // label is used in "What color was the …?"
      "image": "great_dome.svg",
      "color": "blue",                                 // one of config.colors ids
      "orientation": "up",                             // one of config.orientations ids
      "variant": { "scale": 0.85 }                     // altered version for side-by-side
    }
  ],
  "foils": [ /* same shape; shown only in the recognition grid */ ]
}
```

**Two ways to draw an item** (`"render"` in the manifest):

- `"mask"` (the default): a single-color silhouette filled with the item's assigned color (below).
- `"original"`: the file (a full-color SVG such as emoji art, or a PNG/JPG photo) is shown as-is.
  Use it where a silhouette is hard to recognize. Color questions are never asked about these
  items, and their side-by-side variant must use `mirror`, `scale` or `image` (not `color_shift_deg`).

**How color and orientation are applied (mask items).** Every image is used as a CSS mask and filled
with the assigned color, then rotated. The image's shape matters, but its own colors are
ignored. That means **every image must be a single-color shape on a transparent
background**, ideally SVG (a PNG with transparency also works). This is what keeps color
and orientation answers controlled.

**Variants** (side-by-side question) can combine:
`image` (an alternate file, e.g. with a small element removed), `mirror: true`,
`scale: 0.85`, or `color_shift_deg: 25` (slight hue shift of the assigned color).

**Where the images come from** (details in `assets/ATTRIBUTION.md`):

- Most icons come from Material Design Icons (Apache-2.0) and game-icons.net (CC BY 3.0).
  They're copied out of npm packages by `npm run icons`, using the id-to-icon map in
  `scripts/import-icons.ts`. To swap an icon, change the map and run
  `npm run icons -- --force`, or simply replace the SVG file.
- `mit_logo.svg` is the public-domain MIT logo from Wikimedia Commons.
- No photos: every object and foil is a flat icon so none stands out. The Brass Rat is the
  game-icons diamond ring.
- `infinite_corridor.svg` (doorway + infinity sign) and `apollo_capsule_variant.svg` (window
  filled in) were made by hand. `npm run icons` never overwrites these or any non-SVG image.
- `helicopter_variant.svg` (diagonal tail rotor added) and `rocket_variant.svg` (exhaust flame added) were drawn
  here on top of the MDI icons, in the same 24×24 box so the size doesn't change.
- An object without a `variant` is never asked about side by side (e.g. the symmetric DNA helix).
  Variants must look clearly different: no color shifts, no 85% scale, and no mirror on a symmetric
  icon (train, boat and rocket have no mirror variant for that reason). The car has none because
  its direction was too hard to tell.

Run `npm run validate` and restart the server after changing images.

**Reviewing icons: the `/preview` page.** Log in at `/admin`, then open `/preview`. It shows every
object and foil as it looks on a card now, plus its variant, next to alternative icons and
photos. Click an alternative, choose **Keep**, **Use selected** or **Need other**, and add a note.
The Questions and Survey tabs let you try the participant flow and comment on it. **Save feedback**
writes `data/preview-feedback.json`. Alternatives live in `assets/candidates/` with source and
license per file in `index.json`. They are fetched once, with network access, by
`npm run candidates` (`-- --force` to refetch, `-- --only mit` for one theme). Candidates are
not used by the study until they are copied into a theme folder and the manifest is updated.

**Practice board.** The `emoji` theme uses plain emoji (`"emoji": "⭐"` instead of
`image`). Emoji are drawn by the computer's own emoji font and have no color or orientation
control. That is fine because practice is not logged. Make sure the participant browsers have
an emoji font (Windows, macOS and ChromeOS do; minimal Linux may not).

**Card layouts.** Every participant sees the same 8 objects per theme (the manifest's
`objects`), so e.g. "How many of the vehicles could fly?" is always 3. Where the cards sit on
Game A and Game B is **random per participant**: generated when the session is created, seeded
from pid + schedule seed, with no pair placed side by side, and stored in the session's `layouts`
column (also in `sessions.csv`). Reloading keeps the same board.

The practice board still uses the fixed layout in `assets/layouts.json`, and sessions started
before per-participant layouts existed keep using it too. The file is generated once:

```bash
npm run layouts -- --seed 20261025          # refuses to overwrite without --force
```

If you change a manifest's objects, regenerate the layouts **before** data collection.

---

## 5. Running a session

1. Open `http://<server>:3000/run` (log in once per laptop), enter the participant ID, and click
   **Start session**. You can also go straight to `/run?pid=P07`. Without the login, the session
   pages, the data they send (`/api/session/*`) and the game images (`/assets/themes/*`) all refuse.
2. The facilitator uses one shortcut, **Ctrl + Shift + F**.

| Phase | What happens | Facilitator |
| --- | --- | --- |
| Survey | First screen, **filled in by the facilitator**: ask each question aloud and tap the answer. Age, exercise days per week, fitness level (1–5 scale with descriptions), hours slept | Tap answers, then **Save & continue** |
| Baseline | Shows the participant ID and **condition**. Fit the sensor, then click **START** at the same moment as the HR monitor's lap button. The timestamp is logged. | Click START (or press the shortcut), then press the shortcut to begin practice |
| Practice | 3×4 emoji board with on-screen walkthrough hints and the same time limit. Clicks are not logged. | Shortcut when done (pressing early asks for a second press to skip) |
| Exercise / rest 1 | Full-screen instructions for the condition and a **5:00 countdown** (`interval_timer_s`) that waits for **Start** (on screen, or the shortcut) and is logged as an `interval1.start` / `interval2.start` marker. At 0:00 it says "Time's up · Wait for facilitator" and, for the exercise group, opens the facilitator strip at the bottom: **Show Borg scale to participant** fills the screen with the 6–20 scale (verbal anchors, colored green to red) for the participant to point at; tap the number there or in the strip. Optional **peak HR**. The rest group gets no RPE | Start the timer (button or shortcut). Exercise: tap RPE, then shortcut. Rest: shortcut. Pressing before 0:00 or without RPE asks for a second press |
| Board A | Participant presses Start. Cards are face up for `preview_s` with a countdown, then flip down and the play clock (`board_time_limit_s`) starts. When the board is cleared or time runs out, the app advances automatically. | — |
| Exercise / rest 2 | Same as above, with a **1:00 countdown** | Same as above |
| Board B | Same as Board A, with the other theme | — |
| Break | "Short break · Wait for facilitator". Untimed | Shortcut starts the questions |
| SA questions | Both theme blocks, in random order (see §6) | — |
| Done | Thank-you screen | Shortcut returns to the start page for the next participant |

- The participant cannot go back: the browser Back button is suppressed, and the server
  only ever moves a session forward.
- State lives on the server. Refreshing or reopening the URL resumes the current phase.
  A board resumes with matched pairs still face up. Board reloads are logged (`board_x.resume`) and counted in the summary.
- The only on-screen game instruction is "Match the objects." Nothing mentions color,
  orientation or later questions.
- When `DEV_TIMERS=1`, a yellow "DEV TIMERS" badge shows on every screen and on the admin page.

### Test runs and developer mode

The **Test run** panel on `/admin` creates a throwaway session named `TEST-n`. You choose its
condition, board order and starting phase, and you can turn on fast timers (5 s preview) for that
session only. The session opens in a new tab. A purple **TEST** toolbar at the top right of a test
session lets you jump to any phase, restart the current phase, or toggle fast timers. Jumping
clears whatever was recorded from that phase onward. This needs the admin login in that browser.
The sessions table also has **Open** and **Jump to…** controls for test rows.

Test sessions are **left out of every CSV export and the summary**. Delete them from the sessions
table when you're done.
- The phases table records when each exercise/rest phase began and ended (shortcut presses), so you get the real durations.

---

## 6. SA questions

The two theme blocks come in a random order per participant, seeded from
`pid + schedule seed`. With the current config there are **20 questions**: each board block has 9 (1 grid + 2 color +
3 side-by-side + 3 Level 2) (1 grid + 2 color + 3 side-by-side + 3 Level 2), then 2 spoken
environment questions:

1. **Objects**: a grid of the 8 seen objects and 4 randomly chosen foils. The participant taps exactly 8, then Next.
2. Then the single-item questions, in random order, each about a different seen object:
   the fixed side-by-side questions (`sa_side_by_side`, the same objects for everyone: plane,
   helicopter, rocket / beaver, Muddy Charles, Apollo capsule) plus 2 color questions about randomly
   chosen other objects. Color questions only use mask items:
   - **Color**: "What color was the [object]?" The 4 options show the object in each color.
   - **Side by side**: "Which did you see?" The original and altered variant, with left/right randomized.
   - **Orientation** ("Which way was the [object] facing?") is off for now; add it to `sa_questions` to enable it.

3. **Level 2** (end of each block, in `sa_level2_questions` order):
   - **Color pair**: e.g. "Which vehicle was the same color as the train?" 4 picture options: the
     answer plus 3 other seen objects chosen at random per participant (never the cue, never an
     original image, never the cue's color), in random order, all drawn in the neutral gray.
   - **Count**: e.g. "How many of the vehicles could fly?" Text options.
   Options are drawn from a separate random stream, so a PID's Level 1 questions are the same as before Level 2 existed.

4. **Environment SA** (after both blocks): the participant's screen says only "Please stand up and talk
   to your facilitator, who will ask you some questions about the environment." The facilitator presses
   <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> to show the controls, then for each question in
   `oral_sa_questions` asks it, reads the choices, and taps **Correct**, **Incorrect** or **Didn't
   remember** (scored incorrect), then Next. No confidence rating. After the last one the session is done.

Every single-item card question also offers **I don't remember** (scored incorrect,
no confidence rating). The analysis groups Level 1 card questions as **Memory**, Level 2 card questions as **Level 2**,
and environment questions as **SA**.

Each single-item question has an answer and a confidence rating (1–`confidence_scale`).
Both can be changed freely until the participant clicks **Submit**. All images are shown
as they appeared on the board. Correctness is computed on the server from the stored plan
and manifests.

---

## 7. Data and export

Go to `/admin` and log in with `ADMIN_PASSWORD`. The page shows a live card for each
session in progress (phase, time in phase, last activity), every session's progress, and
the schedule. It refreshes every 3 s.

**Heart-rate straps** (Bluetooth, from the admin page):
- Needs Chrome or Edge (Windows, macOS, ChromeOS) and the admin page on **HTTPS** (or
  `http://localhost`); Web Bluetooth is blocked on plain-HTTP addresses like `http://<ip>:8383`.
- Any strap that works with phone apps (standard Heart Rate service) works: Polar H10/H9,
  Garmin HRM-Dual, Wahoo TICKR, Coospo, …. Several straps at once are fine.
- Wet the electrodes, put the strap on, click **+ Connect strap** and pick it in Chrome's list,
  then choose the participant for that strap. Each card shows live bpm, a short trace, and
  warnings for lost skin contact or no readings.
- Readings go to the server every 2 s. If the network drops they are kept in the browser and
  sent when it's back. A dropped strap reconnects by itself. Reloading or closing the admin tab
  disconnects the straps (the page asks first), so keep it open during sessions.
- Readings before a strap is assigned are stored without a pid. The summary gets mean / peak /
  count per phase (`hr_mean_<phase>`, `hr_peak_<phase>`, `hr_n_<phase>`; no-contact readings
  left out), and the explorer shows a heart-rate trace with the phases marked.

**Data explorer** (`/admin/explore`, or click a PID in the sessions table):
- Overview: participants, completed sessions, boards that timed out, and a table of means per
  condition (board times, errors, timeouts, memory / SA accuracy, d′, RPE, peak HR).
- Statistics (refreshes every 30 s, can leave out tagged sessions): dot plots per condition with
  mean ± 95% CI and Welch's t-test; paired MIT vs transport charts with paired t-tests and a
  theme × board-position table; age / fitness / exercise days per week against any outcome
  (per-condition fits, r, the characteristic × condition interaction), a regression with all three
  plus condition, their intercorrelations, and their balance across conditions.
- A sortable participant table; click a row to open that participant.
- Participant view: phase timeline with durations and markers (preview, play, timeout, reload),
  each board drawn with its real images showing how often each card was flipped and the order
  pairs were matched, board metrics and the full click log, RPE / peak HR, survey answers, and
  every SA answer marked right or wrong.
- Test sessions are hidden unless you tick **Include test sessions**.

**Tags and corrections:** click **Edit** on a session row to
- tag the participant with anything off-nominal (`stairs` vs `burpees`, `late start`, `exclude`, …):
  click a suggested tag or type your own, comma separated. Tags show in the sessions table and the
  explorer, and are a `tags` column in `summary.csv` and `sessions.csv`;
- correct the condition, survey answers, or RPE / peak HR (clear both to remove a bout's entry);
- change the participant ID. All their data moves to the new ID and the old one can be run
  again. For a session in progress, reopen the study page with `?pid=<new>` and reassign the strap.

Board A/B can't be edited: they are what the participant was actually shown. Every change is
logged (field, old → new, time) in `edits.csv` and under **Change history** in the edit form.
The suggested tags are edited under **Suggested tags** at the bottom of `/admin` (stored in
`data/tags.json`).

**Cleaning up test data:**
- **Delete** on a session row, or tick several rows and click **Delete selected**, removes
  everything recorded for those participants. They can then start again from the beginning.
- **Reset all data…** deletes every session, click, answer and survey; you must type
  `RESET` to confirm. The schedule is kept.

Both are permanent, so download the CSVs first if you need them.

Download links, each a full table as CSV (every epoch-ms column also gets an `_iso` column):

| File | Contents |
| --- | --- |
| `sessions.csv` | One row per participant: assignment, current phase, timestamps, the SA plan, the card layouts (`layouts`: JSON `{A, B}`, object id per card, row-major) |
| `phases.csv` | Every phase start/end (server ms; client high-res ms where available), plus markers: `baseline.start` (HR lap), `board_a.preview`, `board_a.play` (cards flipped down), `board_a.timeout` (time limit ran out), `board_a.resume` |
| `clicks.csv` | Every card flip: pid, board, theme, seq, card index, object id, outcome (`first_flip` / `match` / `mismatch`), `client_ts` (`performance.timeOrigin + performance.now()`, fractional ms), `server_ts` |
| `sa_responses.csv` | One row per answer (16 per objects grid): question type, item, target, response, correct, confidence, `rt_ms` (shown → final answer choice), `confidence_rt_ms` (shown → final confidence choice), `submit_rt_ms`, `answer_changes`, `confidence_changes`, what was presented (for Level 2 color pairs: the 4 option ids and the neutral color). Level 2 rows are re-scored against the current config on export. Environment rows: response `correct` / `incorrect` / `dont_remember` as marked by the facilitator |
| `bouts.csv` | Per exercise/rest bout (`interval1` before Game A, `interval2` before Game B): RPE, peak HR. Exercise group only |
| `survey.csv` | Age, exercise days/week, fitness (1–5), hours slept |
| `hr_samples.csv` | Every heart-rate strap reading (about 1/s per strap): pid (blank until the strap is assigned), strap id and name, `ts` (server clock, lines up with `phases`), `client_ts`, bpm, `rr_ms` (beat-to-beat intervals, space separated), `contact` (1 / 0 / blank if not reported) |
| `edits.csv` | Every correction made on the admin page: pid (current), field (`condition`, `tags`, `survey.age`, `interval1.rpe`, `pid`, …), old and new value, `server_ts` |
| `summary.csv` | One row per participant (below) |

**Summary columns**

- `A_*` / `B_*`:
  - `cleared`, `timed_out` (1 if the time limit ran out before the board was cleared), `pairs_found`
  - `time_to_clear_ms`: last match minus the moment the cards flipped face down, on the client clock (blank if not cleared)
  - `total_flips`
  - `moves`: completed pairs of flips
  - `efficiency`: pairs found / moves
  - `repeat_errors`: a mismatch where the **second** card's location had already been revealed in an earlier move
  - `missed_matches`: a mismatch where the first card's **partner** had already been revealed, so a match was available
  - `mismatches`: mismatched pairs of flips (errors per game)
  - `reloads`
- `delta_BminusA_*`: B minus A for each of these.
- `q_<type>_acc`, plus `_A` and `_B`: accuracy per question type (`objects`, `color`,
  `side_by_side`, `level2_color`, `level2_count`, `oral`), overall and per board. `q_<type>_conf` is mean confidence.
- `q_objects_hit_rate`, `_fa_rate` and `_dprime`: recognition d′ = z(H) − z(F), using the
  log-linear correction H = (hits+.5)/(targets+1), F = (FAs+.5)/(foils+1) (Hautus, 1995).
- `memory_*` (Level 1 card questions: color, side-by-side), `level2_*` (Level 2 card questions) and
  `sa_env_*` (spoken environment questions, as marked by the facilitator),
  the Question Type factor:
  - `_n`: number of questions
  - `_acc`: accuracy, with "I don't remember" scored as incorrect
  - `_acc_known`: the sensitivity analysis, with "I don't remember" left out of the denominator
  - `_dont_remember_rate`
  - `_conf`: mean confidence
  - `memory_acc_A`/`_B`, `level2_acc_A`/`_B`: accuracy per board (for the theme comparison)
- `level2_acc_excl_color`: Level 2 accuracy without the color-pair questions (only the count
  question remains), e.g. for a participant you know is color blind.
- `rpe_1`, `peak_hr_1`, `pct_hrmax_1` (bout before Game A) and `_2` (bout before Game B):
  %HRmax = peak HR / (220 − age). When a strap recorded the bout, `peak_hr_<n>` is the strap's
  highest reading during `interval1` / `interval2` (= `hr_peak_interval<n>`); otherwise it is the
  value typed in on the RPE screen. `peak_hr_source_<n>` says which (`strap` / `entered`) and
  `peak_hr_entered_<n>` keeps the typed-in value.
- Survey fields: `age`, `exercise_days`, `fitness`, `hours_slept`.

The raw database is `data/experiment.db`. Back it up by copying it while the server is
stopped, or with `sqlite3 data/experiment.db ".backup backup.db"`.

**Clock alignment with the HR monitor.** `baseline.start` holds both the server time and
the participant computer's clock time at the moment START was clicked. Sync the computers' clocks
(NTP) or note the HR monitor's offset once per session.

---

## 8. Project layout

```
config.json                 experiment config
assets/themes/<theme>/      manifest.json + images
assets/layouts.json         fixed card layouts (npm run layouts)
scripts/                    CLI: schedule, layouts, icons, validate
src/lib/                    pure logic shared by server, CLI and tests
  schedule.ts layout.ts metrics.ts sa-plan.ts render.ts validate.ts
  server/                   SQLite, session state machine, admin/export
  components/               Board, Interval, Sa, Survey, ...
src/routes/                 participant page (/), admin (/admin), API (/api/session/*)
tests/                      vitest unit tests
```
