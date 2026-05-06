# PDF Quiz Bookshelf

一个本地运行的通用 PDF 刷题工具。应用启动后显示“题库书架”，用户导入自己的 PDF 题库后会生成题库卡片，点击卡片即可进入对应题库刷题。

本仓库只包含刷题工具代码，不内置任何题库内容。

## 功能

- 题库书架：首页以卡片形式展示已导入题库。
- PDF 导入：在书架页导入 PDF，解析成功后自动保存为一本题库。
- 独立刷题记录：每本题库分别保存已做题、正确率、错题、收藏和上次位置。
- 多种练习范围：支持全部题目、错题、收藏、未做题。
- 多种题型：支持单选题、多选题、判断题和不定项选择题。
- 顺序/随机练习：可以按原顺序刷题，也可以随机刷题。
- 本地持久化：题库保存在浏览器 IndexedDB，刷题进度保存在 localStorage。
- 桌面版打包：可通过 PyInstaller 打包成 Windows exe。

## 适用的 PDF 格式

当前解析器面向文本型 PDF，适合已经带有题号、题型、选项、答案和解析的资料。

推荐格式示例：

```text
1.【单选题】下列说法正确的是（）。
A. 选项一
B. 选项二
C. 选项三
D. 选项四
【答案】A
【解析】这里是解析内容。
```

支持的题型标记：

- `【单选题】`
- `【多选题】`
- `【判断题】`
- `【不定项选择题 01】`

答案支持：

- 单选/多选：`A`、`AB`、`BCD` 等
- 判断：`√`、`×`、`对`、`错`、`正确`、`错误`

注意事项：

- 扫描版图片 PDF 不能直接解析，需要先 OCR 成可复制文本。
- 不同机构 PDF 排版差异很大，解析效果取决于原 PDF 的文本结构。
- 本项目不会上传 PDF 或题库数据，导入和保存都在用户本机完成。

## 使用方式

### 直接使用 exe

在 GitHub Release 下载 `pdf-quiz-bookshelf.exe` 后双击运行：

https://github.com/cfn0324/pdf-quiz-bookshelf/releases/latest

程序会启动一个本地服务并自动打开浏览器页面。导入的题库和刷题记录保存在当前电脑的浏览器数据中，换电脑不会自动同步。

### 本地源码运行

需要 Python 3.10 或更高版本。

安装依赖：

```powershell
pip install pymupdf PyPDF2
```

启动：

```powershell
python launcher.py
```

程序会在本机随机空闲端口启动服务，并打开浏览器。

### 命令行测试 PDF 解析

```powershell
python import_pdf.py ".\your-question-bank.pdf" "题库名称"
```

命令会输出解析到的题库元信息，包括题目总数和题型数量。

## 打包 exe

安装打包工具：

```powershell
pip install pyinstaller pymupdf PyPDF2
```

使用通用版 spec 打包：

```powershell
pyinstaller .\通用刷题题库.spec
```

打包完成后，exe 位于：

```text
dist\通用刷题题库.exe
```

可选自检：

```powershell
.\dist\通用刷题题库.exe --smoke-test
```

如果需要连同一个本地 PDF 测试导入能力：

```powershell
.\dist\通用刷题题库.exe --smoke-test --smoke-pdf ".\your-question-bank.pdf"
```

## 项目结构

```text
.
├── index.html              # 页面结构
├── styles.css              # 页面样式
├── app.js                  # 书架、导入、刷题和本地持久化逻辑
├── launcher.py             # 本地 HTTP 服务和桌面启动入口
├── import_pdf.py           # PDF 文本提取和导入入口
├── question_parser.py      # 通用题目解析器
├── 通用刷题题库.spec        # PyInstaller 打包配置
└── README.md
```

## 数据保存位置

应用数据保存在用户本机浏览器中：

- 导入题库：IndexedDB，库名 `exam-bank-imports-v1`
- 做题记录：localStorage，键名 `exam-bank-progress-v2`

删除浏览器站点数据会清空导入题库和刷题记录。删除某本题库时，也会同时删除该题库对应的刷题记录。

## 隐私说明

- 应用默认只在本机运行。
- PDF 文件通过本地服务解析，不会上传到第三方服务器。
- GitHub 仓库不包含题库 PDF、TXT 或生成后的题库 JSON/JS 文件。

## 开发说明

这个项目没有引入前端构建工具，页面由原生 HTML、CSS 和 JavaScript 实现。桌面版使用 Python 启动本地 HTTP 服务，并通过浏览器打开应用。

主要流程：

1. 用户在书架页选择 PDF。
2. 前端把 PDF 发给本地 `/api/import-pdf` 接口。
3. `launcher.py` 接收文件并调用 `import_pdf.py`。
4. `import_pdf.py` 提取 PDF 文本并交给 `question_parser.py` 解析。
5. 前端把解析结果保存到 IndexedDB。
6. 用户点击题库卡片进入刷题页，记录写入 localStorage。
