# ccmap

[English](README.md) | 简体中文

把 **Claude Code、Codex、Grok 和 DeepSeek Harness** 的用量画成图。ccmap 读取这些工具留在本机的日志，
可以在终端看热力图，在本机生成报告和分享图，也可以发布一个公开的**报告页**，并把徽章放进 GitHub README。

> **隐私：** 只有执行 `push`（或定时执行它的 `start`）时才会上传数据：每日 Token 数、预估费用、会话数和模型名称。
> 提示词、代码和项目名称不会上传。

## 安装

```bash
npm i -g @tao-hpu/ccmap
```

安装后的命令是 `ccmap`：

```bash
ccmap scan      # 在终端查看用量和热力图，不上传数据
ccmap card      # 在本机保存一张 PNG 分享图，不上传数据
ccmap push      # 登记用户名并发布，报告页在 https://ccmap.fim.ai/u/<用户名>
ccmap start     # 每天在后台更新一次
```

不想安装，可以用 `npx @tao-hpu/ccmap@latest scan` 运行一次。

## 统计范围

- **Claude Code**：终端、编辑器扩展，以及 Claude 桌面客户端的 Code。
- **Claude Cowork**：Claude 桌面客户端留在本机的会话（已在 macOS 上验证，Windows 和 Linux 的路径未测试）。
- **Codex**：终端和 Codex 桌面客户端。
- **Grok CLI**、**DeepSeek Harness**。

以下用量在本机没有找到 Token 记录，因此不统计，也不按字数估算：Claude 和 ChatGPT 的普通聊天、
Grok Bot（在云端运行）、Muse 客户端。

## 分享图

| 款式 | 内容 |
| --- | --- |
| `skyline` 城市（默认） | 一天一栋楼，楼高和颜色对应当天的 Token 数。 |
| `mosaic` 马赛克 | 用每天的用量格子拼出 Token 总数。 |
| `receipt` 小票 | 按模型列出 Token 用量和预估合计。 |

每款都有横版 `wide`（1200×630，链接预览用的尺寸）和竖版 `portrait`（1080×1440，带指向报告页的二维码）。

```bash
ccmap card --lang zh --shape portrait                 # 中文竖版
ccmap card --lang zh --style receipt --period 30d     # 最近 30 天的小票
```

`--period` 可选 `7d`、`30d`、`90d`、`year`、`all`（默认），或某一年，如 `2026`。

也可以在报告页的「分享」里选款式、版式、时间范围和配色，然后下载、复制，或发到 X 和微博；
或者直接用网址：`/u/<用户名>.png?card=receipt&shape=portrait&lang=zh`。

## README 徽章

```md
![AI 用量](https://ccmap.fim.ai/u/<用户名>.svg?lang=zh)
```

徽章有热力图（默认）和城市（`style=city`）两款。报告页的「把徽章放进 README」可以选款式、主题、动画和周数，
并生成跟随浅色、深色模式切换的代码。

## 语言

- **网页**：默认跟随浏览器语言，右上角可以切换。网址里带 `lang=zh` 或 `lang=en` 时以网址为准。
- **图片网址**：默认英文，加 `lang=zh` 为中文。在中文报告页复制的链接已带上这个参数。
- **命令行**：`ccmap render` 默认英文，加 `--lang zh` 为中文。`ccmap card` 和 `ccmap report` 用 `--lang zh` 或 `--lang en` 指定；不指定时跟随终端的语言环境。

中文图里的数字以「万」「亿」为单位，1 亿等于 100M。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `ccmap scan [--period …] [--json]` | 汇总本机用量：Token、预估费用、连续天数、模型占比。 |
| `ccmap card [--style …] [--shape …] [--period …] [--theme …] [--lang …] [--out card.png]` | 保存分享图，支持 PNG 和 SVG。 |
| `ccmap report [--out f.html] [--period …] [--theme …] [--lang …]` | 在本机生成完整的 HTML 报告。 |
| `ccmap render [--style heatmap\|city] [--lang …] [--out f.svg]` | 在本机生成徽章 SVG。 |
| `ccmap push [--user <用户名>]` | 发布报告页和徽章，首次执行会登记用户名。 |
| `ccmap start` / `ccmap stop` / `ccmap status` | 开启、关闭、查看每日自动发布。 |
| `ccmap config` | 查看或修改 `~/.ccmap/config.json` 里的设置。 |
| `ccmap update` | 更新到最新版本。 |

## 费用怎么算

费用是估算值：用日志里的 Token 数乘以内置的公开 API 标价（美元）。中文的报告页、分享图和徽章按固定汇率 $1 = ¥6.7 折合人民币显示，终端输出和英文版仍为美元。订阅用户实际支付的金额与它无关。
查不到单价的模型不计入费用，页面上会注明。

## 历史数据

Claude Code 默认只保留约 30 天的日志。ccmap 每次运行都会把每天的汇总存到本机的 `~/.ccmap/history.json`，
之后原始日志被清理，热力图上的记录仍会保留。已经被清理的日志无法找回。

## 更多说明

主题、徽章参数、数据来源、计价细则和自建服务见 [英文 README](README.md)。

许可证：MIT。
