<p align="center"><img src="docs/icon.png" width="96" alt=""></p>
<h1 align="center">BestBefore</h1>
<p align="center">Give files a best-before date. They clean themselves up.</p>
<p align="center">English · <a href="README.pl.md">Polski</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ru.md">Русский</a></p>

<p align="center"><img src="docs/demo.gif" width="360" alt="A file is dropped on the window, gets a date, and is kept longer when the reminder comes"></p>
<p align="center"><a href="../../releases/latest"><b>Download for Windows</b></a></p>

You need that PDF for a week and that screenshot for a day. Then they sit in Downloads for three years, because cleaning up means going through hundreds of files and deciding about each one.

BestBefore asks once, right when you get the file: how long do you need it? You get a reminder before the date. After it, the file moves to the Recycle Bin.

## What it does

![The list of dates, the details of one file and folder rules](docs/light.png)

- **Set a date in one click.** Right-click a file or drop it on the window, then pick today, 3, 7 or 30 days, or your own date.
- **See what goes next.** The ring around each file empties as its date gets closer.
- **Keep it longer.** One click adds 7 days, in the app or in the notification.
- **Take a quick look.** Open a picture, film, sound, PDF or text file from the list, so you know what you are deciding about.
- **Keep a folder tidy.** Every new file in a folder such as Downloads gets the same number of days. Files that are already there are left alone.

![The dark theme: the list, a reminder and history](docs/dark.png)

It follows the light or dark theme of Windows and speaks English, Polish, Simplified Chinese and Russian.

## Your files stay safe

- Files only ever go to the Recycle Bin. There is no code in the app that deletes your files for good.
- Nothing moves without a reminder first, and at least 24 hours pass after it. For "Today" it is one hour.
- A file you edited or moved after setting its date stays until you confirm.
- If a different file now has the same name, it is left alone.
- If the Recycle Bin is off, almost full or too small for the file, the file stays and the app says why.
- More than 10 overdue files, a jump of the clock or a damaged data file put everything on hold until you agree.

## Install

1. Open [the latest release](../../releases/latest).
2. Take `BestBefore-Setup` to install it, or `BestBefore-Portable` to run it without installing.

Windows may show "Windows protected your PC". The app is not signed, because a certificate costs money every year, so SmartScreen does not know its author. Choose **More info**, then **Run anyway**. To check your download first, compare it with `SHA256SUMS.txt` from the release:

```powershell
Get-FileHash .\BestBefore-Setup-1.0.0.exe
```

The installer needs no administrator rights. Uninstalling removes autostart and the right-click entry, and asks whether to remove your list too.

## Shortcut and background work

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
