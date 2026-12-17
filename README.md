<p align="center">
  <img src="app-source/www/assets/logo-512.png" width="128" alt="组卷宝图标">
</p>

<h1 align="center">组卷宝 Zujuanbao</h1>

<p align="center">离线随机组卷与刷题工具 · Android + Windows</p>

## 简介

组卷宝是一款完全离线运行的随机组卷与刷题应用，同时提供 Android 手机版与 Windows 便携版。内置 69 道大学物理选择题（全部为单选题）与 178 道概率统计练习题（第3版，全部为解答题，含参考答案），也支持自助导入包含选择、填空、判断、大题的题库。

- **随机组卷**：按各题型指定数量与范围随机抽题，生成完整试卷；交卷后客观题自动判分，大题对照参考答案自评。
- **专项训练**：按选择、填空、判断、大题单独训练，或混合随机抽题，提交后即时查看解析。
- **题库导入**：支持 JSON、CSV、纯文本与 PDF；默认“题目 / 答案分卷”导入，按题号自动匹配，支持 PDF 分章识别。
- **复习与统计**：错题本、收藏、历史记录、近 7 天练习柱状图、模块掌握度与学习状态轮播。
- **企业级界面（v2.4.0）**：全新深蓝科技风图标；Windows 宽屏侧边栏双栏工作台；快捷下拉菜单、气泡提示、轮播图、手风琴、倾斜卡片、磁吸按钮、滚动渐显等交互效果。
- **概率统计内置题库（v2.6.0）**：新增「概率统计练习题（第3版）」内置题库，第 1—8 章共 178 道解答题，逐题附参考答案与章节解题要点，Android 与 Windows 端同步内置。
- **启动动画与更新提示（v2.5.0）**：冷启动播放深蓝科技风品牌启动动画；启动后自动检查 GitHub Release，发现新版本时在应用内弹出更新提示并展示更新内容，答题中仅显示顶部横幅不打断作答；设置面板支持手动「检查更新」与跳过版本，并可一键打开对应平台的下载页面。

所有题库、错题、收藏、进度与记录仅保存在本机，不上传服务器。

## 下载与使用

- 最新安装包见 [Releases](https://github.com/ZONTIX6/Zujuanbao/releases/latest)。
- 详细使用说明见 [使用说明.md](使用说明.md)。

## 目录结构

```text
.
├── app-source/
│   ├── www/                 # 离线 Web 前端（Android / Windows 共用）
│   ├── android/             # Android WebView 壳工程与构建脚本
│   └── windows/             # Windows Electron 壳工程与打包脚本
├── 题库导入模板/             # JSON / CSV / TXT / PDF 导入模板
├── update.json              # 更新检查备用清单（jsDelivr / raw 回退源）
├── 使用说明.md
└── README.md
```

## 重新构建

Windows 便携版（需要本机有 Electron win32-x64 缓存包）：

```powershell
pwsh -File app-source\windows\build_windows.ps1
```

Android 签名 APK（需要 Android SDK 34 / build-tools 35.0.0 与 JDK 21）：

```powershell
$env:ZJB_KS_PASS = "<你的 keystore 密码>"
pwsh -File app-source\android\build_apk.ps1 -Variant release
```

> 说明：签名密钥目录 `app-source/android/keystore/` 已被 `.gitignore` 忽略，不会上传到仓库。没有本地密钥时，构建脚本会在该目录生成新的 keystore，请自行妥善备份；也可通过环境变量 `ANDROID_HOME` 指定 SDK 路径。

## 版本

当前版本：**v2.6.0**