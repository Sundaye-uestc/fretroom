# 曲目包与练习页

## 给现有视频加上乐句导航

如果你手里有一段已合成 TAB 的视频，可以写一个简单的 `Practice.html`，再从「添加曲谱」同时选择 HTML 和同名视频。这个例子对应一段 12 秒的视频。

```html
<video src="study.mp4"></video>
<script>
const start = 0, len = 12;
const phrases = [[0,"准备",0,"等两拍",false],[2,"上滑",1,"三弦 5 滑 7",false],[7,"回落",2,"放回后再拨",true]];
const groups = [["第一段",1]];
</script>
```

保持每个常量一行，数组用 JSON 写法。播放器只读取字面数据，不运行导入页中的脚本。`start` 是原片起点的秒数，`len` 是导入视频的时长，乐句时间相对导入视频计算。播放器会验证实际时长与声明时长的误差在 0.6 秒以内。

## 把曲目保存在独立文件夹

可复制 [First Light 曲目包](../dist/media/first-light/score.json) 的结构。将素材放在 `dist/media/<id>/`，把下面的 JSON 保存为该文件夹内的 `score.json`。

```json
{
  "id": "my-study",
  "title": "滑弦练习",
  "artist": "本地录音",
  "duration": 12,
  "offset": 0,
  "notation": "fretroom-v1",
  "theme": "seafoam",
  "tuning": "标准调弦",
  "strings": "E A D G B E",
  "phrases": [
    [0, "准备", 0, "等两拍", false],
    [2, "上滑", 1, "三弦 5 滑 7", false],
    [7, "回落", 2, "放回后再拨", true]
  ],
  "groups": [["第一段", 1]],
  "files": [
    {"kind": "video", "url": "media/my-study/study.mp4", "name": "study.mp4", "label": "同步视频"}
  ]
}
```

- 文件夹名与 `id` 一致，只用小写英文字母、数字和连字符。文件路径相对 `dist/`，每首歌的素材放在自己的目录。每个包有一条主视频。
- `phrases` 每行依次为起始秒、标题、编号、演奏提示、是否近似。第一行从 0 秒开始，时间严格递增。编号从 1 连续递增，休止用 0。下一行的起点是本行的结束时间。
- `groups` 每行是段名和该段第一句的编号。可以省略。
- 设定 `cards` 为 `true` 后，每个有编号的乐句需有对应的 `cards/card-001.png` 等谱卡。推荐尺寸 1280 × 426。可以在 `files` 里附上 `pdf`、`text` 和 `gp` 文件。
- `python3 scripts/bundle.py` 会验证本地曲目包并写出 `dist/app/catalog.js` 和 `dist/local.html`。打开后者访问本地集合。发布示例使用独立的 `dist/app/example.js`，只由 `python3 scripts/bundle.py --example` 或示例生成器更新。

## 记谱

一弦在上，六弦在下。弧线上方的 H 与 P 分别是击弦和勾弦。斜线标明滑弦方向，*sl.* 与连弧表示滑到目标品时不再拨弦。曲线上箭头表示先拨再推，竖直上箭头表示先推到位再拨，向下的曲线表示放回。括号内的品位表示前一个音延续。
