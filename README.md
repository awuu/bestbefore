<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.png">
    <img src="docs/hero-light.png" width="860" alt="BestBefore. Give files a best-before date. They clean themselves up.">
  </picture>
</p>

<p align="center">A small Windows app that lets you decide once how long you need a file.</p>

<p align="center">
  <a href="../../releases/latest"><b>Download for Windows</b></a>
</p>

<p align="center">English · <a href="README.pl.md">Polski</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ru.md">Русский</a></p>

<p align="center"><img src="docs/demo.gif" width="380" alt="A file is dropped on the window and gets three days. When the reminder comes, it is kept seven days longer"></p>

You need that PDF for a week and that screenshot for a day. Then they sit in Downloads for three years, because cleaning up means going through hundreds of files and deciding about each one.

BestBefore asks once, right when you get the file: how long do you need it? You get a reminder before the date. After it, the file moves to the Recycle Bin.

## What it does

<p align="center"><img src="docs/light.png" width="860" alt="The details of a file, the calendar and the rules for folders"></p>

- **Set a date in one click.** Right-click a file or drop it on the window, then pick today, 3, 7 or 30 days, or your own date.
- **See what goes next.** The ring around each file empties as its date gets closer.
- **Keep it longer.** One click adds 7 days, in the app or in the notification.

### Look before you decide

Open a picture, film, sound, PDF or text file straight from the list. The look is read-only.

<p align="center"><img src="docs/look.gif" width="860" alt="A picture, a film and a PDF open in the quick look window next to the list"></p>

<p align="center"><img src="docs/look.png" width="860" alt="A picture, a film and a PDF in the quick look window"></p>

### Keep a folder tidy

Every new file in a folder such as Downloads gets the same number of days. Files that are already there are left alone.

<p align="center"><img src="docs/folders.gif" width="380" alt="The rule for Downloads is switched on and set to three days. Two new files get their dates by themselves"></p>

### Light, dark, four languages

It follows the theme of Windows and speaks English, Polish, Simplified Chinese and Russian. Both change without a restart.

<p align="center"><img src="docs/languages.gif" width="380" alt="The settings change through four languages and then to the dark theme"></p>

<p align="center"><img src="docs/languages.png" width="860" alt="The same list in English, Polish, Simplified Chinese and Russian"></p>

## Your files stay safe

<p align="center"><img src="docs/safety.png" width="860" alt="The app says why a file stays, asks after an edit, and stops when it is unsure"></p>

- Files only ever go to the Recycle Bin. There is no code in the app that deletes your files for good.
- Nothing moves without a reminder first, and at least 24 hours pass after it. For "Today" it is one hour.
- A file you edited or moved after setting its date stays until you confirm.
- If a different file now has the same name, it is left alone.
- If the Recycle Bin is off, almost full or too small for the file, the file stays and the app says why.
- More than 10 overdue files, a jump of the clock or a damaged data file put everything on hold until you agree.

<p align="center"><img src="docs/dark.png" width="860" alt="The dark theme: the list, a reminder and the history"></p>

## Install

1. Open [the latest release](../../releases/latest).
2. Take `BestBefore-Setup` to install it, or `BestBefore-Portable` to run it without installing.

Windows may show "Windows protected your PC". The app is not signed, because a certificate costs money every year, so SmartScreen does not know its author. Choose **More info**, then **Run anyway**. To check your download first, compare it with `SHA256SUMS.txt` from the release:

```powershell
Get-FileHash .\BestBefore-Setup-1.0.0.exe
```

The installer needs no administrator rights. Uninstalling removes autostart and the right-click entry, and asks whether to remove your list too.

## Shortcut and background work

<p align="center"><img src="docs/start.png" width="860" alt="First start: the language, one question about background work, and the empty list"></p>

On the first start the app asks whether it should work in the background. You can change the answer in Settings.

| | In the background | Only when opened |
|---|---|---|
| Starts with Windows | yes | no |
| Files go | on time | when you open the app |
| Reminders | Windows notifications | in the window |
| <kbd>Win</kbd> + <kbd>Alt</kbd> + <kbd>E</kbd> | opens the app | off |

If the shortcut is taken, the app uses <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>E</kbd> and tells you. You can also set your own.

In Windows 11 the right-click entry is under **Show more options**.

## Privacy and limits

- No account, no statistics, no network connections. The list is one file in `%APPDATA%\BestBefore`.
- Local NTFS drives only. Network drives, USB sticks and files that exist only in the cloud are refused, with the reason.
- Single files only, not whole folders.
- It works on 64-bit Windows 11. Windows 10 should work too, but it has not been tested.
- Quick look plays the formats that Chromium knows. For others it shows the Windows thumbnail, if there is one.
- It is built on Electron, so it takes about 300 MB on the disk.
- Native speakers have not checked the translations yet.

## Similar programs

- **Storage Sense** is part of Windows and can empty the Recycle Bin and clear Downloads. It uses one rule for the whole folder: files not opened for a number of days. If that is enough for you, you need nothing else. BestBefore lets you decide about each file and reminds you first.
- **Cyber-D's Autodelete** removes files by folder, age and filters. It fits large, repeatable clean-ups better. BestBefore is for files you want to decide about one by one.

## How it works inside

```
src/core      terms, safety rules, file identity, storage. Plain JavaScript, no Electron
src/main      windows, tray, notifications, Recycle Bin, registry
src/ui        the interface, without a framework
src/locales   texts in four languages
test          logic, with a fake disk and clock, and 60 simulated days
e2e           the real app window on temporary files
```

A file is recognised by its NTFS identifier, not by its path, so renaming it does not confuse the app. Time and the disk are passed into the core from outside, which lets a test live through 60 days in a moment.

You need Node.js 24 and Windows:

```
npm ci
npm start
npm test          # logic
npm run test:app  # the real window
npm run build     # installer and portable file in dist/
```

## License

[MIT](LICENSE). The Onest typeface is under the [OFL](src/ui/fonts/OFL.txt).
