# Fretroom

**本地吉他谱库与同步跟弹播放器** · An offline guitar TAB library and practice player.

下载并解压 [Fretroom](https://github.com/Sundaye-uestc/fretroom/archive/refs/heads/main.zip)，用浏览器打开 `dist/index.html`。自带原创练习 **First Light**，听两拍预备后跟着指板和六线谱弹奏。首次使用无需安装依赖，也无需登录。

![First Light 的预推弦练习，指板与六线谱同步高亮](docs/player.png)

## 开始练习

1. 点「开始练习」。右侧选择乐句，或在「浏览全谱」中点击一行跳到对应位置。
2. 从 0.5× 开始，打开「单句循环」。想把两个乐句的衔接单独练习，可以按 A、B 标出循环起止点。
3. 点「添加曲谱」，选择自己的 MP4、WebM、PDF、TXT、Guitar Pro 文件或配套的练习页。视频应带有可播放的音轨，浏览器需支持相应编码。Guitar Pro 文件可以收纳、下载后在外部软件打开。
4. 「识谱指南」中可以直接试弹第 3 句。二弦 10 品的直箭头表示预推全音，拨响后沿曲线回落，再顺着 *sl.* 滑到 8 品。

导入的文件保存在当前浏览器的 IndexedDB，收藏、速度与进度保存在本地。清除网站数据、切换浏览器或更换访问地址会影响可见记录，请保留原件。曲库只播放已有视频和谱件，没有自动扒谱功能。

| 操作 | 快捷键 |
| --- | --- |
| 播放、暂停 | 空格 |
| 上一句、下一句 | `,` 和 `.` |
| 重播本句、单句循环 | R、L |
| 设置循环、清除循环 | A、B、Esc |
| 前后移动 0.25 秒 | ←、→ |
| 前后移动 2 秒 | Shift + ←、→ |
| 全屏、静音 | F、M |

## 本机预览

使用直接打开的文件时，部分浏览器会限制本地存储。也可以用 Node.js 20 或更新版本运行本地服务器，固定端口便于保留练习进度。

```sh
node scripts/serve.cjs 54672
```

浏览器打开 [本机曲库](http://127.0.0.1:54672/)。服务器仅监听本机回环地址，支持视频分段读取。

## 添加自己的同步谱

- [曲目格式与练习页导入](docs/format.md)介绍如何给已有视频添加分句、提示、乐段、谱卡和打印谱。
- [示例乐句](examples/first-light.json)是 80 BPM 的四小节蓝调练习，使用标准调弦。音频使用合成拨弦声，指板、谱卡与视频都来自同一份音符数据。
- 简单的本地导入不改动仓库。需要离线分发自备的曲目包时，在 `dist/media/` 新建独立目录并运行 `python3 scripts/bundle.py`，随后打开 `dist/local.html`。本地曲目目录与索引默认由 Git 忽略。分享文件夹前请检查内容。

## 重建原创示例

只有修改示例或绘谱器时才需要 Python 3.10+、支持 libx264 和 AAC 的 FFmpeg、Poppler 的 pdftoppm 及 [Python 依赖](requirements.txt)。确保这些工具在 PATH 中，也可用 `FFMPEG` 指定可执行文件。

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/build_lesson.py
```

示例脚本为固定的单音练习设计，每小节 8 个八分音符。音符依次写弦号、品位和技法。弦号从高音 1 弦到低音 6 弦，品位范围为 0–12。支持普通拨弦、揉弦、击勾弦、上下滑弦、全音推放和预推全音回落。详见 [制谱脚本](scripts/build_lesson.py)。

## 测试

```sh
node --test tests/reader.cjs
python3 tests/catalog.py
```

另有一组浏览器测试覆盖离线播放、循环、导入、删除和窄屏布局。安装 Chrome 与 Playwright 后运行 `node tests/browser.cjs`。可以用环境变量 `BROWSER_CHANNEL` 选择可播放 H.264 的浏览器通道。

## License

代码与原创示例采用 [MIT 许可证](LICENSE)。图标沿用 [Lucide 和 Feather 的许可声明](dist/app/lucide-LICENSE.txt)。仓库仅附带原创练习。
