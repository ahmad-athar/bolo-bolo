# My Dad's App

A Spanish course for children, built as a web app that installs on an Android phone like a normal app.
No ads, no accounts, no paid tier. It costs nothing to run.

- **Two modes.** *Pictures and sounds* for younger children (no reading or typing) and *Reading and typing too* for older ones.
- **Teaches before it tests.** Every new word is shown with a picture, the Spanish voice and its meaning before any question.
- **Spaced repetition.** Words come back after 1, 3, 7 and 21 days. A word counts as *mastered* only when it's answered right on two days at least a week apart.
- **Speaking practice.** The child hears the word, taps the microphone and says it. Checking is lenient, because speech recognisers are trained mostly on adult voices.
- **Any unit, any order.** Tap a unit on a child's page to start it, practise it or redo it, with its word list and story. Redoing words early doesn't upset the review schedule.
- **Works offline** once opened, except speaking practice, which needs internet.
- **Lessons come from your spreadsheet.** The words live in `content/words.csv`, exported from the *Spanish A1 word list* Sheet.

---

## 1. Put it online (free, about 15 minutes)

1. Create a free account at **github.com** if you don't have one.
2. Click **+** (top right) → **New repository**. Name it `hola-spanish`, choose **Public**, and click **Create repository**.
3. On the new repository's page, click **uploading an existing file**.
4. Unzip `hola-spanish.zip`. Open the `hola-spanish` folder, select **everything inside it** (the `css`, `js`, `content`, `icons` and `tests` folders and the files), and drag it all onto the GitHub page. Wait for the uploads to finish, then click **Commit changes**.
5. Go to **Settings** → **Pages**. Under *Build and deployment*, set **Source** to *Deploy from a branch*, **Branch** to `main` and the folder to `/ (root)`. Click **Save**.
6. Wait a minute or two and refresh. The page shows your app's address, something like
   `https://YOUR-USERNAME.github.io/hola-spanish/`

The repository is public, so anyone with the address can open the app. It holds no personal information: children's names and progress are stored only on each phone.

## 2. Put it on the kids' phones

1. Open the address in **Chrome** on the phone.
2. Tap the **⋮** menu → **Add to Home screen** (or **Install app**). It now opens like any other app.
3. **Install a Spanish voice**, so words are read out properly and offline: open the phone's **Settings**, search for **Text-to-speech**, choose **Google** (Speech Services by Google), then **Install voice data**, and download **Spanish (United States)** or **Spanish (Mexico)**. Menu names differ a little between phones.
4. In the app, open **For grown-ups** → **Sound check** → **Test the voice**.
5. The first time a child taps the microphone, Chrome asks for permission. Tap **Allow**.

Each phone keeps its own progress. Use **For grown-ups** → **Save a backup** now and then.

## 3. Change or add words

The app reads two files in the `content` folder:

| File | Comes from | What it holds |
|---|---|---|
| `words.csv` | the *Word list* tab of the Sheet | one row per word or phrase |
| `units.csv` | the *Units* tab of the Sheet | unit names (and goals) |
| `stories.csv` | the *Stories* tab of the Sheet | the end-of-unit stories and their questions |

To update them:

1. Edit the Sheet.
2. Download the tab as a **CSV** file from the Sheet's download menu, and rename it `words.csv` (or `units.csv`).
3. On GitHub, open the `content` folder → **Add file** → **Upload files**, drop the new file in, and click **Commit changes**.

Phones get the new words the next time they open the app with internet.

Rules for the word list:

- Keep the column names exactly as they are.
- **ID** must be unique, and must not change once children have started, because progress is saved by ID.
- **Unit** is a number. Words are taught in the order of the rows.
- **For** is `Both kids` or `9-year-old`. Only `Both kids` rows that have a **Picture** appear in *Pictures and sounds* mode.
- Each word can have up to three example sentences (**Example**, **Example 2**, **Example 3**, each in Spanish and English). They appear under the new word in *Reading and typing* mode.

## 4. Build more with Claude Code

Claude Code is included in your Claude Pro plan. Connect it to the `hola-spanish` repository and ask for the next feature in plain words. Good next steps:

1. **More end-of-unit stories**: Unit 1's story, *¡Hola, Lola!*, is done. Add one row per line to the *Stories* tab for the next units (ideas are in the *Units* tab).
2. **Record and compare**: the child hears their own recording next to the native voice.
3. **XP, badges and a family goal**: both children add mastered words to one weekly target.
4. **A PIN for each child**, so they can't play on each other's profile.
5. **Sync and a parent dashboard** across phones, using Supabase's free plan.

Run the tests after any change (needs Node.js 18 or newer):

```
node --test tests/*.test.mjs
```

## How it's built

Plain HTML, CSS and JavaScript modules. No build step and no libraries.

| File | Job |
|---|---|
| `index.html` | the page |
| `css/style.css` | the look |
| `js/app.js` | screens, lessons, the grown-ups page |
| `js/lesson.js` | builds each day's session: new words, due reviews, then recall |
| `js/srs.js` | spaced repetition: boxes 1 to 5, when each word comes back, when it's mastered |
| `js/store.js` | saves profiles and progress on the phone, streaks, backup and restore |
| `js/speech.js` | the phone's Spanish voice, and Chrome's speech recogniser |
| `js/characters.js` | Tito and Lola, the cartoon friends, and the other people in stories |
| `js/text.js` | checking typed and spoken answers |
| `js/content.js`, `js/csv.js` | reading the CSV files |
| `sw.js` | the offline copy (it always tries the newest files first) |
| `manifest.webmanifest`, `icons/` | what makes it installable |
| `tests/` | tests for the scheduling, answer checking and lesson building |

## Privacy

- Names and progress stay on the phone. There are no accounts and no tracking.
- Speaking practice uses Chrome's speech recogniser, which sends the recording to Google to turn it into text, only while the microphone button is on.
