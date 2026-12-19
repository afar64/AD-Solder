# 焊点 · AD-Solder

在 Altium Designer 24 的一个文档标签里并排查看原理图、可自由旋转的 3D PCB 和焊接清单。选中位号后，三个视图一起高亮。适合手焊、查找漏焊元件和逐项核对装配变体。

**[中文安装与使用教程](docs/Tutorial.zh-CN.md) · [下载源码 ZIP](https://github.com/afar64/AD-Solder/archive/refs/heads/main.zip) · [第三方声明](THIRD_PARTY_NOTICES.md) · [许可证](LICENSE)**

![文档标签操作示意，U1 在原理图、三维板图和清单中同步高亮](docs/assets/workspace.svg)

*上图是三栏布局的操作示意。内置 Aurora 板使用估算封装。下方的 UNO 实验可验证真实工程、原理图关联与嵌入的 STEP 模型。*

## 第一次使用

本仓库发布源码。Windows x64 用户安装 [Node.js 24](https://nodejs.org/en/download)、[PowerShell 7](https://learn.microsoft.com/zh-cn/powershell/scripting/install/installing-powershell-on-windows)、[.NET 10 SDK x64](https://dotnet.microsoft.com/zh-cn/download/dotnet/10.0)，并确认有 [WebView2 Runtime](https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/)。

1. 下载 ZIP 并完整解压。双击根目录的 **Build-Windows.cmd**。首次构建需要联网下载 npm 和 NuGet 依赖。
2. 在 AD 24.5 打开已保存的 `.PrjPcb`，激活目标 `.PcbDoc`。可先单选一个元件。
3. 双击 **outputs\AD-Solder\Run-AD24.cmd**，进入 **AD-Solder.3D** 标签。无需手动分屏。若脚本入口受限，可在 AD 中打开 `outputs\AD-Solder\AD-Solder.PrjScr`，运行 `Solder.pas > RunSolder`。
4. 在板上按住**左键拖动**旋转，滚轮缩放，右键平移。双击元件放大，按 `F` 恢复整板。点 **3D** 回到默认斜视。
5. 拖动两侧分隔条调整原理图和清单。点 **放大 PCB** 或按 `M` 临时收起两栏，按 `Esc` 还原。点 **布局** 可缩放整个界面。顶部 **已焊高亮** 可切换为 **已焊暗色** 或 **已焊原色**。

没有 AD 也能体验。只安装 Node.js 24 后，在源码根目录运行以下命令，再用支持 WebGL 2 的浏览器打开 `outputs/AD-Solder.html`。

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
```

## 哪个入口适合我

| 入口 | 适用场景 | 输入 |
| --- | --- | --- |
| `outputs/AD-Solder/Run-AD24.cmd` | 在 AD 里使用固定的文档标签 | 当前工程和启动时的单选元件 |
| `outputs/AD-Solder/AD-Solder.exe` | 独立 Windows 窗口 | 选择或拖入本地工程、板卡 |
| `outputs/AD-Solder.html` | 浏览器离线查看 | 选择工程目录，或多选项目、PCB 和原理图 |

AD 标签由 DelphiScript 打开，WebView2 子窗口随标签显示和关闭。3D 使用 Three.js 与 OCCT 绘制已保存的设计。重新保存图纸后请从源文档再运行助手。助手只在启动时读取 AD 的选中项，之后在助手内部联动。

## 用公开工程验收

可选脚本按固定提交从[原作者的 UNO 仓库](https://github.com/Mehdi-KHALFALLAH/My-Arduino-UNO-Design/tree/d0ec36bfc839593b0354060bf075f7a49a5283ae)获取六个设计文件，校验内容后写入 `work/`。它不会自动打开 AD。

```powershell
pwsh -NoProfile -File .\scripts\get-example.ps1
```

打开 `work/project/28_Pin Project V1.1.PrjPcb`。基准板预期 4 页原理图、106 件关联、37 组、96 件待焊、10 件不装、95 件 STEP、1 件 AD 轮廓、323 个焊盘。详细操作见[跟练、测试与排错](docs/Tutorial.zh-CN.md)。

## 开发与验证

从源码根目录运行。完整构建会绑定当前目录中的 EXE 路径。移动目录后运行 `npm.cmd run build:native`。构建前关闭该目录对应的助手标签与独立程序。

```powershell
pwsh -NoProfile -File .\scripts\setup.ps1
npm.cmd test
npm.cmd run smoke
# 以下三项先运行 get-example.ps1
npm.cmd run test:project
npm.cmd run test:windows
pwsh -NoProfile -File .\tests\windows.ps1 -ExerciseRetry
```

浏览器回归默认需要本机 Chrome，可在当前终端设置 `$env:BROWSER_CHANNEL = 'msedge'` 改用 Edge。贡献约定见 [AGENTS.md](AGENTS.md)。

## 适用范围与风险

- AD 嵌入在 Windows x64、AD 24.5.1.21 上验证。其他版本的窗口结构可能不同。独立版、网页和 AD 标签均可查看板图。
- 开发过程中出现过 AD、WebView2 进程异常退出及 Node 下 OCCT WebAssembly 偶发越界。已隔离 Windows 版 STEP 转换并增加有限重试。根因仍未确定，建议用已保存的副本试用。
- 缺少 3D 数据时会显示估算封装。多通道、异形开槽、外部模型和替代料外形要人工核对。装配以正式 BOM、极性和 1 脚标识为准。
- 设计在本机处理。离线 HTML 含图纸、模型与进度，提交问题时请勿上传私有工程或其导出物。

## 许可

自有代码采用 [GNU AGPL v3 或更新版本](LICENSE)（`AGPL-3.0-or-later`）。依赖和第三方设计各自保留原许可。交互参考嘉立创 EDA 的焊接辅助工具，本项目由社区独立开发。详情见[第三方声明](THIRD_PARTY_NOTICES.md)。
