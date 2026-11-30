# Devpost submission: Tripwire

Copy for the #BuildHybridAI 2026 submission form, plus a script for the demo video (3 minutes at most).

- **Tracks:** Web / Chrome. The repo also has an Android app ("Is this a scam?" for the person, and the family viewer); it builds and its unit tests pass, but it has not been run on a phone yet.
- **Demo video (2:21):** https://www.youtube.com/watch?v=nmMQLX8Uk5Q
- **Repository:** https://github.com/cryptrix1598/tripwire (Apache-2.0)
- **Hosted family page:** https://tripwire-buildhybridai.web.app
- **Install the extension without building:** https://github.com/cryptrix1598/tripwire/blob/main/release/tripwire-chrome.zip (unzip, then Load unpacked in chrome://extensions)
- **Chrome Web Store:** submitted for review in November 2026 (the same build as the zip above). Until it is approved, install the zip with Load unpacked.
- **Try it with nothing to install:** https://tripwire-buildhybridai.web.app/demo/ (the practice pages run Tripwire in the page, through Firebase AI Logic)

## Verified, and not yet verified

| Verified (results files in `eval-results/`) | Not verified yet |
| --- | --- |
| Gemini Nano held-out set (28 Nov): 28/28 scams, 0/39 false alarms (the newest round, on its first run before any fix: 8/10) | Use by people in the target age group |
| Cloud-only (28 Nov): 27/28, 1 caution on a Wikipedia page after a quota failure | The Android app on a real phone (it builds and its 38 tests pass) |
| The release zip in a person's own Chrome (by hand, 28 Nov): App Check token valid, Gemini Nano available, practice pages paused | |
| Main corpus in the built extension: 25/25, 0/25, 3,664 vs 23,330 bytes sent (27-28 Nov) | Chrome Web Store install (submitted, in review) |
| 295 unit tests, 42 security-rules tests, 16-step browser run with 0 accessibility problems, live checks against the real Firebase project | Webmail on real mailboxes |

## In three lines

1. **Gemini Nano is the privacy gate, not just the fast path.** It decides most pages on the computer; when it is unsure, it points out the personal details, code removes them, a leak check runs, and only then does a copy go to the cloud model. A receipt shows the person exactly what was sent. On our corpus: the same 25 of 25 scams caught, with 3,664 bytes sent instead of 23,330 (84 percent less).
2. **It steps in at the moment money would leave,** not when a page loads: a card box, a gift-card code, a crypto wallet, a remote-access download, a phone link, a transfer to a new payee on the person's own bank, or gift cards worth $200+ in a real store's cart. The pause asks one question and holds "continue" for five minutes, and the family can answer the hold from their own page.
3. **It is built against the scammer's script:** no pairing code within an hour of a warning, a newly paired family member cannot release a hold, and lowering protection alerts the family.

Why the modes are pinned instead of `PREFER_ON_DEVICE`: each step has one place it is allowed to run (triage, redaction and translation on the device, analysis in the cloud), and Tripwire checks `inferenceSource` after every on-device call, so a private step can never quietly run in the cloud.

On public data we did not write (300 texts from the UCI SMS Spam Collection): 0 false alarms in 150 ordinary texts, 37 of 150 spam flagged; most missed spam is marketing, and 21 "you have won, call this number" texts are a gap we name.

- **Built during the submission period:** work began on 13 Nov 2026, after the contest opened on 11 Nov; the first commit (14 Nov) already holds those first two days of work, and everything since is in the history.

## Tagline

Tripwire steps in at the exact moment you're about to fall for a scam (on a page, in an email, or on the phone) and protects your privacy while doing it.

## Inspiration

Scams aimed at older adults do not work by being read. They work when someone acts: types a card number, buys gift cards, installs a "support" tool, or calls the number on the screen, usually with a stranger rushing them. Existing protection either blocks known bad sites (and misses the email that arrived this morning) or reads everything you do in the cloud. We wanted something that waits for the moment that matters, and that an older person could trust with their inbox.

Fraud losses reported by older adults in the US rose from about $600 million in 2020 to about $3 billion in 2025. Reports from older adults who lost $10,000 or more to business or government imposters rose more than fourfold between 2020 and 2024, and older adults were more than twice as likely as younger adults to report a loss that size. The pattern the FTC describes is a false alarm followed by pressure to move money "to protect it". (Sources: FTC consumer alert of 4 November 2026 and FTC Data Spotlight of August 2025; links in the README.)

## What it does

Tripwire is a Chrome extension with three states.

- **Safe:** nothing is shown. No badge, no banner.
- **Caution:** a deep-blue warning band with one plain sentence and a "Why?" button.
- **Tripped:** a full-page pause that asks one question: *did someone call, text, or email you and ask you to do this?* "Stop and stay safe" is the large button; "I'm sure, continue" is a quiet link.

**The urgency breaker.** Scams run on one weapon: "act now." For the asks that are never legitimate when someone contacts you (buying gift cards, sending crypto or a wire, installing a remote-access program), the pause holds "continue" for five minutes: *"Real emergencies can wait 5 minutes. Scams can't."* It tells the person to hang up first, then call the number on their card. Nothing can make the hold shorter, a reload does not restart or skip it (it is kept per tab and page in the extension, out of the page's reach), and "I'm still not sure" adds five more minutes. If someone in the family is paired, they see the hold on their family page or phone and can answer it once: **"Keep it on hold for 30 minutes"** so there is time to call, or, after talking to them, **"Let it go through"**. The wait becomes a second opinion from a person they trust, not just a timer. The security rules allow exactly those two answers, only from an approved family member, only while the hold runs, and the hold record holds nothing but the kind of step and the times ([firestore.rules](https://github.com/cryptrix1598/tripwire/blob/main/firestore.rules)). Ordinary shopping never sees it ([src/ui/hold.ts](https://github.com/cryptrix1598/tripwire/blob/main/src/ui/hold.ts)).

**Your own bank.** The costliest scams end on the person's real bank site: "your account is compromised, move your savings to a safe account." Nothing on that page looks wrong, because the story is told on the phone, so Tripwire watches the moment instead. When someone starts a transfer (a payee, routing, IBAN, sort code, wire or amount box in a form about sending money) to a **new payee**, or within an hour of a scam warning or a phone-call check on this computer, it pauses with one question, *"Is someone on the phone telling you to move money?"*, and holds "continue" for five minutes. Gemini Nano reads the transfer form **on the device only** (this is their bank; nothing goes to the cloud here), together with a built-in rule for the stories scammers use (a "safe account", moving all your savings, crypto, gift cards, a refund transfer), so the pause can show the most specific reason it has. A transfer to someone they have paid before, with nothing suspicious that hour, is never interrupted ([src/tripwires/transfer.ts](https://github.com/cryptrix1598/tripwire/blob/main/src/tripwires/transfer.ts), `assessTransfer` in [src/inference/router.ts](https://github.com/cryptrix1598/tripwire/blob/main/src/inference/router.ts); practice page: `transfer.html`; field wording from real US, UK, Spanish and French bank forms is tested in [tests/transfer-real.test.ts](https://github.com/cryptrix1598/tripwire/blob/main/tests/transfer-real.test.ts)).

**When protection is turned down.** Scammers coach people into switching protection off: "add our site to your safe list", "turn that warning down", "remove that program." Paired family members get an alert when a site is marked as trusted or the warning level is lowered, each with its own fixed sentence pinned in the security rules. The computer also says "still here" twice a day, so the family page shows when Tripwire last checked in and, after three silent days, suggests a call. If Tripwire is removed, Chrome opens a page that says: if someone on the phone told you to do this, that call is a scam; hang up.

It trips on actions: a card number field (checked locally), a gift-card code field, a crypto wallet field, a phone link, and the download of a remote-access tool. On a page that has not been checked yet, or has changed since, the field or the phone link is held until the check answers. A remote-access download always asks, once per tool, even with no suspicious page open.

**Settings** give a three-step warning level and a list of trusted sites, with a warning aimed at the exact way a scammer would try to abuse that list. **Explanations follow the browser's language**: a verdict that stayed on the device is translated on the device, so "nothing left your computer" stays true.

**Someone on the phone?** Most scams on older people start with a call, which no browser can see. From the Tripwire menu, "Someone is on the phone with me" opens a page where the person answers three questions by tapping big buttons, with no typing: who the caller says they are, what they want (money, gift cards, crypto, a code from the phone, personal details, access to the computer) and how they are acting (rushing, secrecy, "stay on the line"). Tripwire turns the taps into a plain English description, plus anything the person chooses to type, so the model reads clear English whatever language the screen is in. Gemini Nano checks it on the computer first (a redacted second opinion only if it is unsure), and the answer is plain: "Hang up now.", "Be careful." or "Nothing here sounds like a scam", always with "call back on a number you already know". "I hung up" sends the family alert.

**On the phone too.** The Android app adds **Is this a scam?** for the person being protected: share a text or an email to it, or tap what a caller wants. Gemini Nano reads it on the phone first (`ONLY_ON_DEVICE`, with `inferenceSource` checked); only an unsure case goes to the cloud (`ONLY_IN_CLOUD`), redacted and leak-checked. A caller who wants gift cards, crypto, a code, access or a "safe account" move gets "Hang up now" at once. The Android app is built and unit-tested (38 tests) but has not yet run on a real phone; the Chrome extension is the tested product.

**Family Guardian** is optional, and a guessed code is useless: nothing is shared until the person taps "Yes, allow" on their own computer. The person shows an eight-digit code, a relative types it on the family page, and from then on sees that Tripwire stepped in: the time, the kind of scam, the action, and whether they stopped. Never the page, the email, or anything typed.

**Try it:** the practice pages at https://tripwire-buildhybridai.web.app/demo/ need no install. The code, results and install zip are at https://github.com/cryptrix1598/tripwire. The Chrome Web Store listing (https://chromewebstore.google.com/detail/kogkolidoemfofpfppmifbmogipahagn) was in Google's review at submission time; until it is live, install the zip with Load unpacked.

## How we built it

### How we used Firebase AI Logic

The on-device model is not a cheaper copy of the cloud model. It is a **privacy gate in front of it**.

1. Built-in warning signs (plain rules, no AI) decide whether a page is worth checking at all. Most pages never reach a model.
2. **Gemini Nano on the device**, called through Firebase AI Logic with `InferenceMode.ONLY_ON_DEVICE`, scores the page. Clearly safe pages stop here. Clear scams trip here, with zero bytes sent.
3. Only when the device is unsure does anything leave: the text is redacted by regular expressions, then by the on-device model, then by regular expressions again, and checked for leaks. If the check fails, nothing is sent.
4. **Gemini in the cloud**, called through Firebase AI Logic with `InferenceMode.ONLY_IN_CLOUD`, sees redacted text only and returns a structured verdict.

The person can open "See exactly what was sent" and read the redacted text for themselves. Every verdict carries its route, and the person sees it in plain words: "Checked on your device · nothing left your computer", or "Personal info removed · sent for a deeper check". We pin the inference mode for each call instead of using `PREFER_ON_DEVICE`, and check `response.inferenceSource`: if a call that must stay local was answered by the cloud, the result is thrown away.

Other Firebase pieces:

- **App Check**, enforced on both AI Logic and Firestore. reCAPTCHA cannot load on a `chrome-extension://` origin under Manifest V3, so the release build uses a custom provider whose tokens come from Tripwire's own hosted page: a hidden frame on `/attest.html` passes a real reCAPTCHA Enterprise check and hands back an App Check token. The page answers only Tripwire's fixed extension ID, and the release build contains no debug token (the build script checks). Development and automated test builds use a debug token, because reCAPTCHA refuses automated browsers. The hosted family page attests with reCAPTCHA Enterprise. We tested enforcement from outside: an AI Logic request without a token gets HTTP 401 and a Firestore read without a token is refused.
- **Remote Config** holds thresholds, the prompt version and keyword lists, with local defaults.
- **Auth** (anonymous) is the device identity; **Firestore** holds pairing codes and alerts. The security rules reject any alert that is not exactly five fixed fields, so page or email text cannot be stored even by a modified client. The rules have their own test suite.
- **Hosting** serves the family page.

Chrome's Prompt API is not available in service workers, so inference runs in an offscreen document.

### The rest of the stack

TypeScript (strict), Manifest V3 with WXT, React, Shadow DOM for the in-page UI, the Firebase JS SDK (`firebase/ai`, App Check, Auth, Firestore, Remote Config), zod for validating model output. One file makes every AI call; one file holds every word of copy; one stylesheet holds the design tokens shared by the extension and the family page.

## Accomplishments that we're proud of

| Test (results files in [eval-results/](https://github.com/cryptrix1598/tripwire/tree/main/eval-results)) | Scams caught | False alarms |
| --- | --- | --- |
| Held-out set, Gemini Nano first (28 Nov) | 28 / 28 | 0 / 39 (27 real websites, 12 everyday messages) |
| Same set, no Gemini Nano (cloud only) | 27 / 28 | 1 / 39 (a caution from the rules after a quota failure) |
| Same set, simple rules only | 3 / 28 | 0 / 39 |
| Newest round, first run, before any fix | 8 / 10 | 0 / 10 |
| Main corpus in the built extension | 25 / 25 | 0 / 25 |
| Phone calls described by taps, Gemini Nano first | 12 / 12 | 0 / 8 |
| Public SMS data we did not write (UCI, 300 texts) | 37 / 150 spam (most of the rest are ads) | 0 / 150 |

**Privacy, measured:** on the main corpus, 3,664 redacted bytes left the computer, against 23,330 with no on-device model: about 84 percent less, with the same detection.

**What we got wrong, and published:** the first held-out run caught 6 of 10 and took 51 seconds on long pages; the newest round caught 8 of 10 on its first run; the cloud-only path hits the free quota under bursts; and short "you have won, call this number" texts slip past the keyword gate. Each is in the README with what changed.

**Engineering:** 295 unit tests (plus 38 for the Android app), 42 security-rules tests, a 16-step browser run with 0 accessibility problems, 14 hostile-page tests, live checks against the real Firebase project; every screen in English, Spanish and French.

## Challenges we ran into

- **Our own test set flattered us.** A held-out run caught only 6 of 10 new scams: the keyword gate, tuned on our corpus, never showed four of them to a model. Long real pages took 51 seconds because the on-device model was given whole pages. We rebuilt the gate around the shape of a request (an ask for money or credentials, plus pressure, secrecy or a number to call), gave the models a short excerpt, and changed on-device redaction so the model lists personal details and code does the replacing. A second, fresh round of scams was then caught 6 of 6.
- **An article about a scam is not a scam.** One run paused the Wikipedia page on tech support scams. Pages that keep saying "scam" and "victim" now need the cloud model to agree before anything is shown.
- **False alarms.** A tool that cries wolf gets uninstalled by exactly the people who need it. A local-only trip needs the model's confidence and the rule score to agree, and the corpus run fails on a single false alarm.
- **App Check in an extension.** reCAPTCHA cannot load on `chrome-extension://`. The release build gets real tokens from a hidden frame on our own hosted page, which passes reCAPTCHA Enterprise and answers only Tripwire's fixed extension ID. No server and no paid plan; development and test builds use a debug token, because reCAPTCHA rightly refuses automated browsers.
- **Where the model can live.** Not in the service worker; the offscreen document is the answer.
- **"Continue" must be narrow.** Our first version remembered "I'm sure, continue" for a whole site, which in Gmail would have silenced every later email. It now applies to one page.

## What we learned

Test on data you did not write for. And hybrid inference is most interesting when the two halves do different jobs. Here the small model protects privacy and handles the easy cases; the large model handles the hard ones and never sees a name or a card number.

## What's next for Tripwire

Getting through Chrome Web Store review (submitted), so a family can install Tripwire for a parent in one click. Running the Android app on real phones (its "Is this a scam?" check for texts and calls, and the family viewer), push alerts, more languages than English, Spanish and French, and testing with older users and their families.

## Built with

firebase, firebase-ai-logic, gemini, gemini-nano, chrome-prompt-api, firebase-app-check, recaptcha-enterprise, firestore, firebase-auth, firebase-remote-config, firebase-hosting, chrome-extension, manifest-v3, typescript, react, wxt, vite, zod, vitest, playwright, axe-core, kotlin, android

## "Try it out" links

The form takes bare links only; what each one is for is in the **Try it** paragraph at the end of "What it does".

- https://tripwire-buildhybridai.web.app/demo/
- https://github.com/cryptrix1598/tripwire
- https://chromewebstore.google.com/detail/kogkolidoemfofpfppmifbmogipahagn

## The other form questions

Paste these answers as plain text: Devpost documents Markdown only for the project story, so these have no Markdown in them. The bold labels are the questions; do not paste them.

**Organization name (if applicable):** leave blank (entered as an individual).

**What date did you start this project? (MM-DD-YY):** 11-13-26


**Is your project new, or did it exist before Nov 11, 2026:** New. This project did not exist before Nov 11, 2026.

**Which Platform(s) did you use to build your project?:** Web (Chrome) only. The Android app has not run on a real phone, so it is not entered as a platform.

**Explain how your project meets the main technology requirement:**

Tripwire uses Firebase AI Logic (the firebase/ai Web SDK) for hybrid inference, with each call pinned to one side. Gemini Nano runs on the device through InferenceMode.ONLY_ON_DEVICE: it scores the page, and when it is unsure it removes names, numbers and addresses from the text. Only that redacted text goes to Gemini in the cloud through InferenceMode.ONLY_IN_CLOUD. Every on-device answer is checked with response.inferenceSource, and a local call answered by the cloud is thrown away. App Check (reCAPTCHA Enterprise) is enforced on AI Logic and Firestore. On our test corpus this sent about 84% fewer bytes to the cloud than a cloud-only design, with the same detection. Code: https://github.com/cryptrix1598/tripwire/blob/main/src/inference/firebaseEngine.ts and https://github.com/cryptrix1598/tripwire/blob/main/src/inference/policy.ts

**Provide a URL to a working demo, hosted application or test build of your project:** https://tripwire-buildhybridai.web.app/demo/

**Testing instructions or credentials the judges need to test your project, if any:**

No account or password is needed.

Step 1: Quickest, nothing to install: open https://tripwire-buildhybridai.web.app/demo/ and follow the four-step tour.

Step 2: The full extension: download https://github.com/cryptrix1598/tripwire/raw/main/release/tripwire-chrome.zip and unzip it. In Chrome 139 or later on a desktop, open chrome://extensions, turn on Developer mode, click "Load unpacked" and choose the unzipped folder. (Once the Chrome Web Store listing is live, install from https://chromewebstore.google.com/detail/kogkolidoemfofpfppmifbmogipahagn instead.)

Step 3: Open the practice pages at https://tripwire-buildhybridai.web.app/demo/ and try the fake bank, gift card, tech support, crypto and bank transfer pages. Every page is invented; nothing real is charged or downloaded.

Step 4: To see the on-device path: Chrome 139 or later on a desktop with about 22 GB of free disk and either more than 4 GB of video memory or 16 GB of RAM with 4 or more cores. Turn on chrome://flags/#prompt-api-for-gemini-nano-multimodal-input, restart Chrome, then press "Get private checking ready" on Tripwire's setup screen 2 to download the model. The first check after Chrome starts can take 20 to 30 seconds while Nano loads: Tripwire holds a click for up to 10 seconds, and its built-in rules show a caution after 5 if the page looks wrong. Without Nano, Tripwire uses the redacted cloud path, and the pause says which path it took.

Step 5: Optional, the family page: Tripwire's settings show an eight-digit code. Enter it at https://tripwire-buildhybridai.web.app, then tap "Yes, allow" on the computer.

**Provide a URL to your open-source license within your code repository:** https://github.com/cryptrix1598/tripwire/blob/main/LICENSE (Apache-2.0; also shown in the repository's About section).

**The three eligibility checkboxes** (age of majority, eligible jurisdiction, not an employee or agent of the sponsor or administrator): tick each one only if it is true for you.

## Image gallery

**Thumbnail:** `video/thumbnail.png` goes in the thumbnail field only. Do not add it to the gallery too; it would repeat.

**Gallery:** upload these five in this order, each with its caption (1280x800 PNGs, all under 250 KB):

| Order | File | Caption |
| --- | --- | --- |
| 1 | `store/framed-1.png` | A fake bank page asks for a card number and PIN. Tripwire pauses it, checked by Gemini Nano on the computer; nothing was sent. |
| 2 | `store/framed-2.png` | A new recipient on the person's real bank: "Is someone on the phone telling you to move money?" and a five-minute hold. |
| 3 | `store/framed-3.png` | Someone on the phone? Tap who they say they are and what they want, and get "Hang up now" at once, with the reasons a moment later. |
| 4 | `store/framed-4.png` | The family page shows that Tripwire stepped in (the time, the kind of scam, whether they stopped), never the page or email. |
| 5 | `store/framed-5.png` | Settings in plain words with large text: a three-step warning level and trusted sites. English, Spanish and French. |

---

## Demo video (2:21) and voice-over

https://www.youtube.com/watch?v=nmMQLX8Uk5Q · recorded by `scripts/demo-video.mjs` in Chrome with Gemini Nano (the family scenes in Chromium against the live project), cut by `scripts/demo-edit.py` from the shared list in `scripts/demo_plan.py`, voiced by `scripts/demo-voice.py`. Voice-over generated with ElevenLabs.

| Clip | Scene | Voice-over |
| --- | --- | --- |
| 01 | The call | "Mom gets a call: her bank was hacked. Move your savings now, and tell no one." |
| 02 | The problem | "Scams like this cost older Americans billions every year." |
| intro | What Tripwire does | "Tripwire is a free Chrome extension for older adults and their families. It stays quiet while you browse, and steps in at the moment a scam asks for money. Google's Gemini Nano checks right on your computer, so what you do stays private." |
| 03 | A fake bank text | "A fake bank text. Gemini Nano reads it right on the computer and pauses the page with one question. Checked on your device: nothing left the computer. 'Why' shows the reasons, and one big button ends it." |
| 04 | Internet cut off | "Now the internet is cut off. The scam email is still paused, decided on the computer." |
| 05 | An ordinary checkout | "An ordinary checkout. A quick check, then nothing, even while typing a card." |
| 06 | Fake tech support | "Fake tech support. The phone number is paused before it can dial." |
| 07 | Gift-card code | "Pay us in gift cards? The code box is paused." |
| 08 | Crypto | "A crypto deal that can't lose? The wallet box is paused." |
| 09 | Gift cards at a store | "Eight hundred dollars in gift cards at a store: one question, five minutes to think." |
| 10 | Their own bank | "Her own bank, a new recipient. One question, and a five-minute hold." |
| 11 | The family page | "Her family sees the hold on their own page, and keeps it on hold for thirty minutes." |
| 12 | The pause updates | "On Mom's screen, the pause updates." |
| 13 | Is this call a scam? | "During a call, she taps what the caller is saying. No typing. Tripwire says: hang up now. When it asks the cloud for a second opinion, she can see exactly what was sent, with her personal details already removed on the computer." |
| results | Results | "We tested Tripwire on a separate set of twenty-eight scams. With Gemini Nano, it caught all twenty-eight, with zero false alarms on twenty-seven real websites and twelve everyday messages. Simple rules alone caught just three." |
| 14 | How the hybrid works | "Gemini Nano decides on the computer. The cloud only sees a redacted copy. Eighty-four percent less data." |
| 15 | Close | "Tripwire. Free and open source, in English, Spanish and French." |
