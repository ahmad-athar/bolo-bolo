# Bolo Bolo

Spanish and Arabic lessons and English speaking practice for children, built as a web app that installs on an Android phone like a normal app. *Bolo* means "speak!" in Urdu.
No ads, no accounts, no paid tier. It costs nothing to run.

- **Two modes.** *Pictures and sounds* for younger children (no reading or typing) and *Reading and typing too* for older ones.
- **Two languages to learn.** Latin American Spanish, and Arabic (Fusha, Modern Standard Arabic) with full vowel marks and English letters underneath (كِتَاب, *kitaab*). Each child's page has a switch for Spanish, Arabic and English talk, and each course keeps its own progress and streak.
- **Teaches before it tests.** Every new word is shown with a picture, the voice and its meaning before any question.
- **Spaced repetition.** Words come back after 1, 3, 7 and 21 days. A word counts as *mastered* only when it's answered right on two days at least a week apart.
- **Speaking practice.** The child hears the word, taps the microphone and says it. Checking is lenient, because speech recognisers are trained mostly on adult voices.
- **Any unit, any order.** Tap a unit on a child's page to start it, practise it or redo it, with its word list and story. Redoing words early doesn't upset the review schedule.
- **English talk.** A second tab on each child's page for spoken English: chats with Tito and Lola where the child answers out loud, *Speak for 30 seconds* on a topic (the app counts the words, and the time grows to 60 and 90 seconds as they get better), and *Say it like me*, where the child copies a sentence and hears their own recording. *Start today's talk* strings one of each together, about 5 minutes. Grown-ups see minutes spoken, words per 30 seconds over time, and recordings.
- **Works offline** once opened, except speaking practice, which needs internet.
- **Lessons come from your spreadsheets.** The Spanish words live in `content/spanish-words.csv`, exported from the *Spanish A1 word list* Sheet, and the Arabic words in `content/arabic-words.csv`, from the *Arabic word list* Sheet.

---

## 1. Put it online (free, about 15 minutes)

1. Create a free account at **github.com** if you don't have one.
2. Click **+** (top right) → **New repository**. Name it `bolo-bolo`, choose **Public**, and click **Create repository**.
3. On the new repository's page, click **uploading an existing file**.
4. Unzip `bolo-bolo.zip`. Open the `bolo-bolo` folder, select **everything inside it** (the `css`, `js`, `content`, `icons` and `tests` folders and the files), and drag it all onto the GitHub page. Wait for the uploads to finish, then click **Commit changes**.
5. Go to **Settings** → **Pages**. Under *Build and deployment*, set **Source** to *Deploy from a branch*, **Branch** to `main` and the folder to `/ (root)`. Click **Save**.
6. Wait a minute or two and refresh. The page shows your app's address, something like
   `https://YOUR-USERNAME.github.io/bolo-bolo/`

The repository is public, so anyone with the address can open the app. It holds no personal information: children's names and progress are stored only on each phone.

## 2. Put it on the kids' phones

The easiest way: open **https://ahmad-athar.github.io/bolo-bolo/setup.html** in Chrome on the phone (or scan the QR code it shows on a computer). It checks the phone and walks through each step below, with buttons to install the app, test the voices and test the microphone. The app links to it from the first screen and from **For grown-ups** → **Phone setup**.

By hand:

1. Open the address in **Chrome** on the phone.
2. Tap the **⋮** menu → **Add to Home screen** (or **Install app**). It now opens like any other app.
3. **Install a Spanish voice**, so words are read out properly and offline: open the phone's **Settings**, search for **Text-to-speech**, choose **Google** (Speech Services by Google), then **Install voice data**, and download **Spanish (United States)** or **Spanish (Mexico)**. Menu names differ a little between phones.
4. **Install an Arabic voice** the same way: download **Arabic**.
5. In the app, open **For grown-ups** → **Sound check** and test each voice. Most phones already have an English voice; if not, download **English (United Kingdom)** or **English (United States)** the same way. You can choose a British or American accent there.
6. The first time a child taps the microphone, Chrome asks for permission. Tap **Allow**.

Without a family account, each phone keeps its own progress. Use **For grown-ups** → **Save a backup** now and then.

The app used to be called *My Dad's App*, at `…/hola-spanish/`. If a phone still has that icon, remove it and install the app again from the new address. The children's progress and recordings are kept, because the phone stores them for the whole `github.io` site, not for one address.

## Family accounts (optional)

A family can keep the children's progress in Firebase, so it survives a lost phone and can be used on more than one phone. The app still saves everything on the phone first and works offline; it syncs when there is a connection.

There are two kinds of phone:

- **A grown-up's phone** signs in with Google (or an email and password made in the Firebase console). It shows the whole family, and any child can use it.
- **A child's own phone** needs no Google account. On the grown-up's phone, **For grown-ups** → **Children's phones** → **Link a phone** makes a one-time code (6 letters and numbers, works once, for 24 hours). On the child's phone, **I have a code from a grown-up** (first screen) or **For grown-ups** → **Use a code**. That phone then shows only that child, with no family controls, and syncs with the family. If it already had other children on it, it says so and takes them off. The grown-up can see each child's linked phones and remove one; the child's phone can also unlink itself.

The Firebase project is `bolo-bolo-52450` (free Spark plan, database in Singapore). To set one up from scratch:

1. Create a Firebase project and register a web app. Put its config in `js/firebase-config.js`.
2. **Authentication** → **Sign-in method**: switch on **Google** (public name *Bolo Bolo*), **Anonymous** (the children's phones' nameless logins) and, if you want, **Email/Password**. Under **Settings** → **Authorized domains**, add `ahmad-athar.github.io`. Under **Settings** → **User actions**, keep **Enable create (sign-up)** ticked: a parent's first Google sign-in and a child's phone both create an account.
3. **Google Cloud console** (console.cloud.google.com, same project) → **APIs & Services** → **Credentials** → **Web client (auto created by Google Service)** → **Authorized redirect URIs** → add `https://ahmad-athar.github.io/bolo-bolo/` → **Save**. Google sign-in doesn't use a pop-up window (those fail in installed apps on Android and in Firefox): the page goes to Google and Google sends it back to this address with a one-time code, which Firebase swaps for the sign-in.
4. **Firestore Database** → **Create database** (Standard edition). Then open **Rules**, replace everything with the contents of `firestore.rules`, and click **Publish**.

If a phone already has children when a grown-up signs in, a child with the same name as one in the account is joined up with them, and the rest are added. Recordings never leave the phone.

How the two copies are put together (`js/merge.js`): a word keeps whichever copy has been practised more, streaks kept up on two phones join up, stories and English talk keep everything either phone did, the latest change of name or animal wins (on a child's phone, the grown-ups' always does), and a child removed on one phone is removed on all of them.

Where things are kept (see the top of `js/cloud.js`): `families/{login id}` (the children's names, animals and lesson types, and the codes made), `families/{login id}/kids/{child id}` (one child: a copy of the name and animal, words, streaks, stories, English talk, milestones), `families/{login id}/devices/{phone login}` (the children's linked phones) and `pins/{code}` (codes waiting to be used). The rules in `firestore.rules` let a grown-up's login read and write only its own family. A linked phone can read and update only its own child, not the name or animal, and can't see the other children or the family's list. A code can only be looked up by typing it exactly, only before it expires, and linking uses it up.

## Milestones and pictures to share

Children earn milestones for words learned and mastered, days in a row, units finished, stories read, and English chats and minutes of talk. A new one shows up at the end of a lesson, story or talk, and every one is on the child's **My milestones** page, with the next few to aim for.

Any milestone, or a summary of the child's progress, can be turned into a bright picture (1080 × 1350, made on the phone) and sent with the phone's share menu, such as WhatsApp, or saved to the gallery. The picture shows the child's first name and animal, what they did, and Tito and Lola. The message with it has a link to the setup page. Grown-ups can switch the picture buttons off under **For grown-ups** → **Milestone pictures**.

Milestones earned on one phone appear on the others through the family account. Children who already had progress when milestones arrived get theirs quietly, without a pile of announcements.

## 3. Change or add words

The app reads these files in the `content` folder. Each name starts with the language it teaches.

| File | Comes from | What it holds |
|---|---|---|
| `spanish-words.csv` | the *Word list* tab of the *Spanish A1 word list* Sheet | one row per word or phrase |
| `spanish-units.csv` | the *Units* tab of the Spanish Sheet | unit names (and goals) |
| `spanish-stories.csv` | the *Stories* tab of the Spanish Sheet | the end-of-unit stories and their questions |
| `arabic-words.csv`, `arabic-units.csv`, `arabic-stories.csv` | the *Word list*, *Units* and *Stories* tabs of the *Arabic word list* Sheet | the same, for Arabic |
| `english-talk-chats.csv` | edit on GitHub | English chats: one row per line Tito or Lola says |
| `english-talk-topics.csv` | edit on GitHub | *Speak for 30 seconds* topics, helper questions and an example talk |
| `english-talk-sentences.csv` | edit on GitHub | *Say it like me* sentences, in sets of five |

To update them:

1. Edit the Sheet.
2. Download the tab as a **CSV** file from the Sheet's download menu, and rename it to match the table above (for example `spanish-words.csv`, or `arabic-words.csv` for Arabic). A file with any other name is ignored.
3. On GitHub, open the `content` folder → **Add file** → **Upload files**, drop the new file in, and click **Commit changes**.

Phones get the new words the next time they open the app with internet.

Rules for the word list:

- Keep the column names exactly as they are.
- **ID** must be unique, and must not change once children have started, because progress is saved by ID.
- **Unit** is a number. Words are taught in the order of the rows.
- **For** is `Both kids` or `9-year-old`. Only `Both kids` rows that have a **Picture** appear in *Pictures and sounds* mode.
- Each word can have up to three example sentences (**Example**, **Example 2**, **Example 3**, each in the language and in English). They appear under the new word in *Reading and typing* mode.

Rules for the Arabic word list:

- Write every Arabic word and sentence **with all its vowel marks**. The app works out the English letters from them, so a missing mark gives wrong English letters.
- Leave the last word of a sentence without its ending vowel, the way it is said at a pause (كِتَاب, not كِتَابٌ).
- The **English letters** column shows what the app will display. To change one by hand, edit that cell; to let the app work it out again, clear it.
- IDs start with `AR-`, so they never clash with the Spanish ones.

Rules for the English talk files:

- **Level** is `young` (the *Pictures and sounds* child) or `older`.
- In `english-talk-chats.csv`, a row with an **Example** is the child's turn: the character says **Says**, the child answers out loud, then the character says **Reply**. **Starter** is the sentence start shown to help (`My favourite colour is ___.`). **Min words** is how many words count as a full answer; **Needs** lists words that must be in it, separated by `|` (for example `please`). `{name}` becomes the child's name, and `{answer}` in **Reply with answer** becomes what the child said in the blank.
- Keep each chat, topic and set ID the same once children have started, because progress is saved by ID.

## 4. Build more with Claude Code

Claude Code is included in your Claude Pro plan. Connect it to the `bolo-bolo` repository and ask for the next feature in plain words. Good next steps:

1. **More end-of-unit stories**: Unit 1's story, *¡Hola, Lola!*, is done. Add one row per line to the *Stories* tab for the next units (ideas are in the *Units* tab).
2. **XP, badges and a family goal**: both children add mastered words to one weekly target.
3. **A PIN for each child**, so they can't play on each other's profile.
4. **Sync and a parent dashboard** across phones, using Supabase's free plan.

Run the tests after any change (needs Node.js 18 or newer):

```
node --test tests/*.test.mjs
```

## How it's built

Plain HTML, CSS and JavaScript modules, with no build step. The only library is Firebase, for family accounts, bundled into `js/vendor/firebase.js` (see the top of that file to rebuild it). Phones without a family account never download it.

| File | Job |
|---|---|
| `index.html` | the page |
| `css/style.css` | the look |
| `js/app.js` | screens, lessons, the grown-ups page |
| `setup.html`, `js/setup.js` | the phone setup guide: checks Chrome, installing, voices, microphone, offline copy |
| `js/courses.js` | the language courses (Spanish, Arabic): files, voice, praise words, keyboard |
| `js/arabic.js` | English letters from vowelled Arabic, and comparing Arabic answers |
| `js/talk.js` | English talk: reading the content, checking spoken answers, word goals and progress |
| `js/talk-ui.js` | English talk screens: chats, speak for 30 seconds, say it like me, today's talk |
| `js/recorder.js` | recording the child's voice and keeping the latest recordings on the phone |
| `js/lesson.js` | builds each day's session: new words, due reviews, then recall |
| `js/srs.js` | spaced repetition: boxes 1 to 5, when each word comes back, when it's mastered |
| `js/store.js` | saves profiles and progress on the phone, streaks, backup and restore |
| `js/sync.js` | the family account: sign in and out, when to sync, error messages |
| `js/merge.js` | puts a phone's progress and the account's copy together |
| `js/milestones.js` | which milestones a child has reached, what's next, and the words for each |
| `js/share-card.js` | draws a milestone as a picture and opens the share menu |
| `js/cloud.js`, `js/firebase-config.js`, `js/vendor/firebase.js` | talking to Firebase |
| `firestore.rules` | the database rules: each family login sees only its own family |
| `js/speech.js` | the phone's Spanish, Arabic and English voices, and Chrome's speech recogniser |
| `js/characters.js` | Tito and Lola, the cartoon friends, and the other people in stories |
| `js/text.js` | checking typed and spoken answers |
| `js/content.js`, `js/csv.js` | reading the CSV files |
| `sw.js` | the offline copy (it always tries the newest files first) |
| `manifest.webmanifest`, `icons/` | what makes it installable |
| `tests/` | tests for the scheduling, answer checking, lesson building, Arabic, English talk and syncing |

## Privacy

- Without a family account, names and progress stay on the phone. With one, the children's names, animals and progress are also kept in the family's Firebase database, which only that family's login can read. There is no tracking and no advertising.
- Speaking practice uses Chrome's speech recogniser, which sends the recording to Google to turn it into text, only while the microphone button is on.
- *Say it like me* recordings are saved only on the phone (the latest 40 per child) and are never uploaded.
