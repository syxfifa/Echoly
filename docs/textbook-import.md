# 外研版小学英语（三年级起点）真实教材导入指南

Echoly 已内置外研版小学英语（三年级起点）8 册架构（定义在 `data/books.js`）：

| Book ID | 册次 | 课标版本 | 单元结构 |
| :--- | :--- | :--- | :--- |
| `grade3-upper` | 三年级英语上册 | 2024 新课标版 | Unit 1–6 |
| `grade3-lower` | 三年级英语下册 | 2024 新课标版 | Unit 1–6 |
| `grade4-upper` | 四年级英语上册 | 2024 新课标版 | Unit 1–6（已上线） |
| `grade4-lower` | 四年级英语下册 | 2024 新课标版 | Unit 1–6 |
| `grade5-upper` | 五年级英语上册 | 现行版 | Module 1–10 |
| `grade5-lower` | 五年级英语下册 | 现行版 | Module 1–10 |
| `grade6-upper` | 六年级英语上册 | 现行版 | Module 1–10 |
| `grade6-lower` | 六年级英语下册 | 现行版 | Module 1–10 |

## 1. 整理真实词表 CSV

推荐对照「国家中小学智慧教育平台」正版电子课本的目录和书后 Word List 整理，每册一份 UTF-8 CSV，表头如下：

```csv
unit,unitTitle,unitTitleZh,day,kind,english,chinese,syllables,keyword
U1,Let's be friends!,交朋友,1,word,hello,你好,hel · lo,
U1,Let's be friends!,交朋友,1,phrase,good morning,早上好,good-mor-ning,
U1,Let's be friends!,交朋友,1,sentence,Hello! I'm Sam.,你好！我是萨姆。,,hello
```

- `kind` 支持 `word`（单词）、`phrase`（短语）、`sentence`（句子）。
- `syllables`、`keyword` 均为选填。

## 2. 校验并导入教材文件

先做一次试运行校验格式，并检查 `data/phonics.js` 缺失的自然拼读词条：

```bash
node scripts/import-book.mjs --book grade4-lower --input grade4-lower.csv --dry-run
```

补齐缺失的自然拼读词条后，正式导入并写入 `data/books/<bookId>.js`：

```bash
node scripts/import-book.mjs --book grade4-lower --input grade4-lower.csv --source "外研版三起点四年级下册" --activate
```

## 3. 生成分册音频包

使用开源 Piper 语音模型（或 `--original-pack` 导入本地录音 ZIP）生成该册音频包：

```bash
python scripts/generate-pronunciation.py --book grade4-lower path/to/en_US-voice.onnx
```

执行完成后运行自测确认全部通过：

```bash
node scripts/self-test.mjs
```
