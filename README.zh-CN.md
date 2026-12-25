<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.png">
    <img src="docs/hero-light.png" width="860" alt="BestBefore：给文件设置保留期限，到期自动清理。">
  </picture>
</p>

<p align="center">给文件设置保留期限，到期自动清理。</p>

<p align="center">
  <a href="../../releases/latest"><b>下载 Windows 版</b></a>
</p>

<p align="center"><a href="README.md">English</a> · <a href="README.pl.md">Polski</a> · 简体中文 · <a href="README.ru.md">Русский</a></p>

<p align="center"><img src="docs/demo.gif" width="380" alt="把文件拖到窗口上设置期限，收到提醒后再保留几天"></p>

那个 PDF 只需要一周，那张截图只需要一天，结果它们在“下载”文件夹里待了三年。

BestBefore 只在你拿到文件时问一次：需要保留多久？到期前会提醒你，到期后文件移到回收站。

## 功能

- 右键单击或拖到窗口上，一次点击即可设置期限
- 文件旁的圆环显示剩余时间
- 在应用或通知中点击“再保留 7 天”
- 快速预览图片、视频、音频、PDF 和文本
- 为某个文件夹（例如“下载”）中的新文件自动设置期限

<p align="center"><img src="docs/look.gif" width="860" alt="快速预览图片、视频和 PDF"></p>

<p align="center"><img src="docs/folders.gif" width="380" alt="“下载”文件夹的规则为新文件设置期限"></p>

<p align="center"><img src="docs/languages.png" width="860" alt="四种语言的同一列表"></p>

## 文件安全

- 文件只会移到回收站，应用绝不会永久删除文件。
- 移动之前一定先提醒，并且提醒后至少等待 24 小时。“今天”期限为一小时。
- 设置期限后修改或移动过的文件会等待你确认。
- 只要有疑问，文件就会保留，并说明原因。

<p align="center"><img src="docs/safety.png" width="860" alt="应用会说明文件为何保留"></p>

## 安装

1. 打开[最新版本](../../releases/latest)。
2. 下载 `BestBefore-Setup`，或免安装的 `BestBefore-Portable`。

应用没有付费签名证书，因此 Windows 可能显示 SmartScreen 警告。请选择**更多信息**，然后选择**仍要运行**。校验和见 `SHA256SUMS.txt`。

在 Windows 11 中，右键菜单项位于**显示更多选项**下。快捷键 `Win + Alt + E` 在后台运行时可用。

## 限制

- 仅支持本地 NTFS 磁盘和单个文件
- 已在 Windows 11 上测试，尚未在 Windows 10 上测试
- 不联网，无账号，无统计

完整说明见[英文版](README.md)。许可证：[MIT](LICENSE)。
