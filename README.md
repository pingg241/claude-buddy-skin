# claude-buddy-skin

[中文](#中文) · [English](#english)

## 中文

给 Claude Code 的 `/buddy` 宠物换物种。选好物种（还能挑稀有度、闪光、眼睛、帽子）后，buddy 就会变成那一只，外观、摸摸和玩耍动画都是该物种自带的。

> 非官方 mod，与 Anthropic 无关。

### 安装

在 Claude Code 终端会话的输入框里输入：

```
/plugin install buddy-skin --marketplace pingg241/claude-buddy-skin
```

出现 `Add marketplace?` 时输入 `y`，再按回车选第一个范围（user）。

也可以在命令行里装：

```
claude plugin install buddy-skin --marketplace pingg241/claude-buddy-skin
```

### 前提

- 能正常使用 `/buddy`：用 Pro、Max 或 Ultra 订阅登录，Claude Code v2.1.347 及以上，全屏模式（`/tui fullscreen`），并且已经孵化了 buddy。
- 只在 2026 冬季活动期间有效（到 2027-01-03 UTC 为止）。活动结束后 buddy 会下线，这个 mod 也就不起作用了。

### 用法

- `/buddy-skin`：打开选择面板。依次点物种、稀有度、闪光、眼睛、帽子，再点「应用」。可以直接用鼠标点；用键盘的话，Tab 或方向键移动，Enter 按下，Esc 关闭。
- `/buddy-skin 企鹅 传说 闪光`、`/buddy-skin husky epic hat ushanka`：直接用文字指定。物种可以写编号、英文名或中文名。
- `/buddy-skin off`：恢复成你账号本来的那只。
- `/buddy-skin status`：看看现在是哪只。

点「应用」后宠物马上就会换过来：面板会自动运行一次 `/buddy-skin-status`，buddy 插件就在这时重新读取账号。记录里会随之多一行 `buddy-skin registered /buddy-skin-status but no answer came back…`：这不是错误。插件自己运行的命令，引擎不会交给它自己回应，所以总会显示这一行，可以忽略。你的选择会被记住，以后启动 Claude Code 自动生效。

### 原理

buddy 的长相是用「账号 ID + 赛季固定字符串」哈希后抽出来的（FNV-1a 加 mulberry32，依次抽稀有度、物种、眼睛、帽子、闪光、属性）。这个 mod 只在内置 buddy 插件（`cc-plugin-buddy`）读取账号信息时，也就是调用 `session.identity`、读 `~/.claude.json` 和 `buddies.json` 的时候，交给它一个预先算好的替身 ID，让它自己抽出你选的那一只。

- 只影响 buddy 插件，Claude Code 的其他部分和你的登录都不受影响。
- 孵化记录仍按你真实的账号写回磁盘，并且只会增加、不会被删掉：buddy 插件写回的内容会先和磁盘上的记录合并。
- 10,296 种组合各自对应的替身 ID 已经离线算好，放在 `hooks/table.ts`，所以选完立刻生效。
- 名字、性格和属性也是一起抽出来的，所以会跟着变。
- 只改这台电脑的终端。桌面版和网页版会自己计算，不受影响。

### 卸载

```
/plugin uninstall buddy-skin
```

### 致谢与许可

代码以 MIT 许可发布，见 [LICENSE](LICENSE)。`hooks/catalog.ts` 里的物种列表、眼睛、帽子和字符画来自 [claude-buddy-forge](https://github.com/dwkim0101/claude-buddy-forge)（MIT，© 2025 dwkim0101）。字符画原本出自 Claude Code，归 Anthropic 所有，这里只用于面板预览，不在本仓库的 MIT 许可范围内。详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## English

Pick the species of your Claude Code `/buddy` pet, along with its rarity, shiny, eyes and hat. The buddy then becomes that species, with its own frames and its own pet and play animations.

> Unofficial mod, not affiliated with Anthropic. The picker's labels are in Chinese.

### Install

At the prompt of a Claude Code terminal session:

```
/plugin install buddy-skin --marketplace pingg241/claude-buddy-skin
```

Answer `y` to `Add marketplace?`, then press Enter to pick the first scope (user).

Or from a shell:

```
claude plugin install buddy-skin --marketplace pingg241/claude-buddy-skin
```

### Requirements

- A working `/buddy`: a Pro, Max or Ultra login, Claude Code v2.1.347 or later, fullscreen mode (`/tui fullscreen`), and a hatched buddy.
- The winter 2026 season, which runs until 2027-01-03 UTC. When it ends, the buddy leaves and this mod has nothing left to change.

### Usage

- `/buddy-skin` opens the picker. Click a species, rarity, shiny, eyes and hat, then 应用 (Apply). With the keyboard, Tab or the arrow keys move, Enter presses and Esc closes.
- `/buddy-skin penguin legendary shiny` or `/buddy-skin husky epic hat ushanka` picks by text. A species can be given by number, English name or Chinese name.
- `/buddy-skin off` brings back your account's own buddy.
- `/buddy-skin status` shows which one is in use.

The buddy changes as soon as you press 应用 (Apply): the picker runs `/buddy-skin-status` once, which is when the buddy plugin reads the account again. That leaves a line `buddy-skin registered /buddy-skin-status but no answer came back…` in the transcript. It is not an error: the engine never lets a plugin answer a command it ran itself, so the line always shows and can be ignored. Your pick is saved and applies again whenever Claude Code starts.

### How it works

The buddy's look is rolled from a hash of the account id plus a season salt (FNV-1a, then mulberry32 drawing rarity, species, eyes, hat, shiny and stats in that order). When the built-in buddy plugin (`cc-plugin-buddy`) reads the account through `session.identity`, `~/.claude.json` or `buddies.json`, this mod hands it a precomputed stand-in id, so the plugin rolls the buddy you picked by itself.

- Only the buddy plugin sees the stand-in id. The rest of Claude Code and your login are untouched.
- The hatch record is still saved under your real account id, and hatches are only ever added: what the buddy plugin writes is merged with the record on disk first.
- Stand-in ids for all 10,296 combinations were computed offline and live in `hooks/table.ts`, so a pick applies at once.
- The name, personality and stats come from the same roll, so they change too.
- Only this machine's terminal changes. The desktop app and the web roll their own buddy.

### Uninstall

```
/plugin uninstall buddy-skin
```

### Credits and license

The code is MIT licensed; see [LICENSE](LICENSE). The species list, eyes, hat art and sprite frames in `hooks/catalog.ts` come from [claude-buddy-forge](https://github.com/dwkim0101/claude-buddy-forge) (MIT, © 2025 dwkim0101). The sprites were drawn for Claude Code and belong to Anthropic. They are included only for the picker's preview and are not covered by this repository's license; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## 友情链接 / Links

- [LINUX DO](https://linux.do)
