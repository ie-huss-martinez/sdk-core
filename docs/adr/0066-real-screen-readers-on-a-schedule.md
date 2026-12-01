# 0066. Real screen readers on a schedule

- **Status:** Accepted
- **Date:** 2026-11-23
- **Refines:** [ADR 0065](0065-screen-reader-tests-with-a-virtual-screen-reader.md), with the real screen readers its virtual one stands in for
- **Amended:** 2026-11-29: VoiceOver's steps expect what VoiceOver says by its own conventions, the runner tells its silence from speech, and Chrome's runs check that Alt with an arrow doesn't leave the page. See "Notes: what each screen reader does its own way"

## Context

[ADR 0065](0065-screen-reader-tests-with-a-virtual-screen-reader.md) checks what a virtual screen reader says on every pull request. It can't hear what only a real one does: the containers focus enters, a control's changing state, how NVDA's browse and focus modes treat a `grid` or a `listbox`. Those stay with the manual passes in ui and learn-sdk, which nobody has run yet.

[Guidepup](https://github.com/guidepup/guidepup) drives NVDA on Windows and VoiceOver on macOS from JavaScript, at the OS level: it presses keys as a person would, and logs what the screen reader says.

### What the hosted runners can do

Probed on GitHub's hosted runners, 2026-11-23, on a page with two buttons, a toggle, a listbox and a polite live region, pressing Tab, Shift+Tab and Enter:

| Pairing | Result |
|---|---|
| NVDA, real Chrome through Playwright's `chrome` channel, `windows-latest` | Every control's name, role and state, and the live announcement. The same in two runs. |
| NVDA, real Firefox 160, opened by the OS | The same, once Firefox's first-run Terms of Use and onboarding are skipped by its enterprise policies. Before that, NVDA read the dialog instead of the page. |
| VoiceOver, real Safari 27.2, opened by the OS, `macos-26-arm64` | Every control and the live announcement in one run. The next run read VoiceOver's "You are currently on an image…" hint first, and the live announcement came back empty. |
| A Thai voice for NVDA | Installed as Windows' `Language.TextToSpeech~~~th-TH` feature: the OneCore voice Pattara. It takes about 14 minutes. |

- **The browsers must be the real ones.** A screen reader reads the accessibility tree the browser engine builds, so Playwright's patched Firefox or its WebKit build isn't evidence for a person using Firefox or Safari. Playwright can't drive Safari at all. Guidepup doesn't need Playwright: it presses keys at the OS level, so the OS can open the page in the runner's own browser.
- **NVDA** is GPL-2.0. Guidepup downloads it from its own GitHub releases and checks each download's SHA-256. It's run, never redistributed.
- **VoiceOver** needs permissions written to macOS's TCC database, which System Integrity Protection guards. It's off on the hosted macOS runner, so guidepup's setup can write them.

## Decision

**A workflow runs real screen readers on the manual passes' steps, weekly and by hand, never on every pull request.**

- **Pairings, all real browsers:** NVDA with Chrome and with Firefox on Windows, and VoiceOver with Safari on macOS. Chrome opens through Playwright's `chrome` channel; Firefox and Safari through the OS. Every key goes through guidepup.
- **Scripts follow the manual passes** ([ui's](../../packages/ui/docs/testing/manual-pass.md) list, lanes and moving-clips tables, and the multiple-choice table of [learn-sdk's](../../packages/learn-sdk/docs/testing/screen-reader-pass.md)), on the catalogue's static build and learn-sdk's Vite example, served on the runner.
- **NVDA asserts.** Each step names fragments that must be said: a control's name and role, a toggle's state, and each live announcement. They're matched as whole words, without case or punctuation, and a state never matches its opposite ("pressed" isn't in "not pressed"). So NVDA's phrasing can drift without failing, and a missing name, role, state or announcement fails the job.
- **A known bug is a strict expected failure.** A step that fails today for a bug in a component keeps its expected fragments and names the bug's issue and the pairings it fails on. There it must fail: if it passes, the job fails and says to remove the marker. So a fix can't go unnoticed, and a marker can't outlive its bug. A marker can name the fragments its bug keeps from being said; then any other fragment missing still fails the step, so a bug can't hide another (amended 2026-11-24). An unmarked step that fails, or a marked step that fails on another pairing, fails the job as before.
- **A problem in the runner is reported, not judged** (amended 2026-11-24). A step that the runner, not a component, keeps from working on a pairing, such as NVDA in Firefox starting outside the page in a job's second script ([#213](https://github.com/ie-huss-martinez/sdk-core/issues/213)), is marked report-only there, with the runner's issue. It's reported on the run and never fails it, since it may pass in one run and fail in the next, which a strict marker can't hold. A component's bug is never marked so.
- **Every utterance counts.** Guidepup keeps only the first utterance of each command by default; these runs capture all of it, or a control's name said after its container, or an announcement after a focus change, would be lost.
- **VoiceOver reports, and fails only when it can't start,** until its transcripts are steady across runs. What it's expected to say follows its own conventions, recorded in the notes below (amended 2026-11-29). Its spoken hints are turned off, the page settles before the first key, and each step waits until speech has stopped, counting phrases as [ADR 0065](0065-screen-reader-tests-with-a-virtual-screen-reader.md)'s entry does. A pull request that changes the workflow runs each of its scripts three times, and the differences go in the pull request.
- **Every run saves a transcript per script,** with what was said at each step, what was missing, and the operating system, browser and screen reader versions, as an artifact and on the run's summary page.
- **The Thai voice is installed only in learn-sdk's job,** since it takes most of that job's time.
- **When it runs:** weekly, by hand before a release, and on pull requests that change the workflow or its scripts. A Windows and a macOS runner for every pull request would cost more than the changes it would catch, and its transcripts are read by a person.
- **The scripts install with their own lockfile, without install scripts.** The one they have, `ffmpeg-static`'s, downloads ffmpeg for guidepup's screen recordings, which these runs don't make.

## Alternatives considered

- **Playwright's own Firefox and WebKit, through `@guidepup/playwright`:** simpler, and not the browsers people use. A transcript from them would be presented as evidence it isn't.
- **Every pull request:** the earliest warning, at the price of two more runner types on every change, for checks that a person still reads.
- **Asserting full phrases:** NVDA's wording changes with its versions and settings. Fragments for the meaning, the manual passes' own rule, catch what matters without failing on punctuation.
- **VoiceOver asserting from the start:** its probe runs differed, so it would fail at random until steadied. Report-only keeps its transcripts coming without a check nobody trusts.
- **A self-hosted Mac or Windows machine:** steadier, and a machine to keep, secure and pay for.

## Consequences

- What NVDA says for ui's list and timeline, and for learn-sdk's player in Thai, is checked weekly in real Chrome and Firefox, and a regression in a name, role, state or announcement fails the run.
- **The manual passes shrink, and don't go away.** Browse mode, how the structure reads as a page, and anything VoiceOver says until it's steady stay with a person.
- **A schedule finds a regression after it's merged,** up to a week later, where the virtual screen reader of [ADR 0065](0065-screen-reader-tests-with-a-virtual-screen-reader.md) finds most of them on the pull request.
- **Hosted runners can change under it:** a new macOS image could turn SIP on, or a Firefox could show a new first-run screen. The run then fails to start, says so, and the probe's findings above are where to start.
- **Follow-up:** VoiceOver moves to asserting once its transcripts are steady. They were the same in three runs of each script on 2026-11-29; a few weekly runs that agree are the next evidence, and [#222](https://github.com/ie-huss-martinez/sdk-core/issues/222), where macOS sometimes refuses the keys, has to be settled first.

## Notes: what each screen reader does its own way

Added on 2026-11-29. The maintainer asked that these runs replace the manual passes wherever they can. For that, a failing step has to mean something, so a difference that's a screen reader's own convention is written into the scripts as one, with the run that showed it, and is no longer a failure. A difference that's a component's bug stays a known failure with its issue.

### How VoiceOver's speech is captured

Guidepup reads VoiceOver's last phrase for about two seconds after each command, and logs one entry for it. Three things follow, found in [run 46184282244](https://github.com/ie-huss-martinez/sdk-core/actions/runs/46184282244) and fixed in the runner:

- **Silence used to read as speech.** When VoiceOver says nothing new, its last phrase is still the one before, and guidepup logs it again. A step that expected "pressed" passed on the previous step's words, and a silent step looked spoken. The runner now keeps only what's new in each entry (`newSpeech` in `steps.mjs`).
- **Late speech was lost.** VoiceOver's log only grows with a command, so anything said more than two seconds after a key was never heard, however long the runner waited. It now listens once more after a step's keys, for a second and a half.
- **The item is recorded.** Each step saves what VoiceOver's cursor is on, with its state, such as "rice, selected, toggle button". It follows focus, and it's where VoiceOver keeps a state it doesn't say.

### VoiceOver's conventions

Each is in `.github/screen-readers/conventions.mjs`, named by the steps it applies to. The evidence is [run 46186370690](https://github.com/ie-huss-martinez/sdk-core/actions/runs/46186370690), the first with the item recorded, and [run 46189894641](https://github.com/ie-huss-martinez/sdk-core/actions/runs/46189894641), where each script ran three times and said the same.

| VoiceOver | NVDA, for the same thing | What the step expects of VoiceOver |
|---|---|---|
| **Names a toggle's state only when it's pressed,** as "selected". An unpressed one is "Mute, toggle button" | "Mute, toggle button, not pressed" | The name and the role, and that neither "pressed" nor "selected" is said |
| **Says nothing when the control that has focus changes under it:** pressing a toggle, or a row's control whose name holds its state | "pressed"; "Show Photo, not pressed" | Nothing said. The new state on the item: "to eat, selected, toggle button"; "Show Photo, not pressed" |
| **Names what's around a control after it, and not every container:** "Mute, toggle button, Track 1, Voice, group"; a toolbar isn't named, the region around it is | "Track 1, Voice, grouping. Track 1, Voice, tool bar. Mute, toggle button" | Fragments in any order, as for NVDA. A step for both names only what both say |
| **Says a group's description again, after a pause:** "…Choices for question 1, กิน, group", then "กิน" | Doesn't say the description at all ([#217](https://github.com/ie-huss-martinez/sdk-core/issues/217)) | The prompt, once or twice |
| **Reads a grid as a table,** and no row's selection | "table", with "selected" on a selected row | The rows' names. The selection is the known failure [#208](https://github.com/ie-huss-martinez/sdk-core/issues/208), there too |

The second row is the one a person should weigh: a VoiceOver user who presses a choice hears nothing, and learns the new state only by reading the item again. It's how VoiceOver treats every toggle on the web, so the components don't work around it, and [ui's manual pass](../../packages/ui/docs/testing/manual-pass.md) asks whether that's enough.

### What isn't a convention

Two things VoiceOver doesn't say are marked as known failures, with their issues, and not as its conventions:

- **A list row's selection** ([#208](https://github.com/ie-huss-martinez/sdk-core/issues/208)), as above.
- **The result of a check in learn-sdk's player** ([#269](https://github.com/ie-huss-martinez/sdk-core/issues/269)). "1 of 2 right" isn't said, by the shortcut or by the Check button, in nine runs of nine. The transcript isn't cut off: the runner listens for more than five seconds, the check runs, and VoiceOver says the same announcer's words for a placed word on the same page. Announcing it later, and wording it differently, were both tried on the runner and changed nothing, so nothing in learn-sdk was changed. The runner can say what's spoken, not why: the next step is a person with a Mac.

### Keys

- **"Ctrl" with an arrow is ⌘ on a Mac.** The list's step pressed Control+↓ on every system. On macOS that's the system's own shortcut, for an application's windows: in one run of three it took focus out of the page, and every later script of that run heard nothing. The step now presses `Mod`, as the manual pass always said.
- **Alt with ← and → in Chrome.** The moving-clips script opens the story in Chrome with a page on each side in its history, and a step fails if the tab leaves the story. That's the manual pass's check that these keys don't go Back or Forward, for Chrome. Firefox is opened by the system, with no history and no address to read, so there it stays with a person.

