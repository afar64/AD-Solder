# AD-Solder 中文教程

这份教程从全新下载开始，最后用真实 `.PrjPcb` 完成一次定位、标记、备份和恢复。第一次练习请用内置模拟板或公开样板副本。正式焊接前再按自己的 BOM 核对。

[下载和构建](#install) · [内置示例](#demo) · [在 AD 中打开](#altium) · [公开 UNO 实验](#uno) · [旋转与定位](#controls) · [进度与导出](#progress) · [排错](#help) · [开发验证](#verify)

<a id="install"></a>
## 1. 下载和构建

### 1.1 先选使用方式

| 目标 | 需要准备 | 第一次生成后运行 |
| --- | --- | --- |
| 在 AD 的独立标签中焊接 | Windows x64、AD 24、Node.js 24、PowerShell 7、.NET 10 SDK、WebView2 Runtime | `outputs\AD-Solder\Run-AD24.cmd` |
| 在 Windows 单独查看工程 | 与上面相同，可不安装 AD | `outputs\AD-Solder\AD-Solder.exe` |
| 只用浏览器体验 | Node.js 24 和支持 WebGL 2 的 Edge 或 Chrome | `outputs\AD-Solder.html` |

AD 文档嵌入在 **24.5.1.21** 上实测。程序通过脚本打开专用文档，在文档里放置 WebView2 子窗口。板图由 Three.js 绘制，STEP 由 OCCT 转换。安装 AD 20 不会让 AD 24 启动器自动兼容它。

### 1.2 下载源码

1. 打开 [GitHub 项目主页](https://github.com/afar64/AD-Solder)，选择 **Code → Download ZIP**，或[直接下载 main 分支 ZIP](https://github.com/afar64/AD-Solder/archive/refs/heads/main.zip)。
2. 右键 ZIP，选择“全部解压”。放到自己有写权限、准备长期保留的位置。路径中可以有空格和中文，请避免英文单引号 `'`。
3. 进入同时含有 `Build-Windows.cmd`、`package.json`、`native` 和 `scripts` 的文件夹。下文称它为**源码根目录**。不要在压缩包预览窗口里运行。
4. 已有 Git 的用户也可以执行下面的命令。两种下载方式任选一种。

```powershell
git clone https://github.com/afar64/AD-Solder.git
Set-Location -LiteralPath .\AD-Solder
```

### 1.3 安装必要工具

- [Node.js](https://nodejs.org/en/download) 选 24.x，包含 npm。下载依赖和打包页面时使用。
- [PowerShell 7](https://learn.microsoft.com/zh-cn/powershell/scripting/install/installing-powershell-on-windows) 的命令是 `pwsh`。系统自带的 Windows PowerShell 5.1 不能运行本仓库的完整构建脚本。
- [.NET 10](https://dotnet.microsoft.com/zh-cn/download/dotnet/10.0) 选 **SDK → Windows → x64**。仅安装 Runtime 缺少编译工具。编译出的程序运行时依赖 .NET 10 Desktop Runtime x64。
- [WebView2 Runtime](https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/) 用于承载 Windows 版界面。若系统已安装可直接使用。

安装后重新开一个终端。在源码根目录的资源管理器地址栏输入 `pwsh` 并回车。依次检查这些命令。

```powershell
Get-Location
Test-Path -LiteralPath .\package.json
node --version
npm.cmd --version
$PSVersionTable.PSVersion
dotnet --list-sdks
dotnet --list-runtimes
```

`Test-Path` 应返回 `True`。完整构建应能看到 Node 24、PowerShell 7、10.x SDK 和 `Microsoft.WindowsDesktop.App 10.x`。如果只构建网页，只需先确认 Node 和 npm。

### 1.4 生成程序

**完整 Windows 版**可直接双击 `Build-Windows.cmd`，也可在源码根目录运行下面一条命令。它只在项目目录安装依赖，不修改 AD 的配置。

```powershell
pwsh -NoProfile -File .\scripts\setup.ps1
```

首次需要联网下载 npm 和 NuGet 包。完成后应存在这些文件。请保留整个目录，尤其是 `runtimes`、`licenses`、`.dll` 和 `.json` 文件。

```text
outputs/
├── AD-Solder.html
└── AD-Solder/
    ├── Run-AD24.cmd
    ├── Start-AD24.ps1
    ├── AD-Solder.PrjScr
    ├── Solder.pas
    ├── Solder.dfm
    ├── AD-Solder.3D
    ├── AD-Solder.exe
    ├── AD-Solder.html
    └── 使用说明.md
```

**只生成网页**时，在新解压目录运行下面两行。首次已装好项目依赖后，只需再次执行第二行。`npm ci` 会重建当前目录的 `node_modules`，已有开发环境请先确认目录或另用新副本。

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
```

有 PowerShell 7 时也能用 `.\Build-Windows.cmd -WebOnly`。生成后直接打开 `outputs\AD-Solder.html`，无需本地服务器。

<a id="demo"></a>
## 2. 用内置 Aurora 板先练一遍

双击 `AD-Solder.exe` 或打开离线网页。没有传入工程时会显示 **Aurora · 控制板示例**。它由程序生成，没有原理图文件，所有封装均为估算模型。初始状态是 17 组、43 件、200 个焊盘。

1. 搜索 `U1`，看到 STM32F103 和橙色标记。不要按住搜索框拖，鼠标要移到深色的板图画布上。
2. 按住左键横向或纵向移动。左上角角度随视角变化，可以连续翻到底面。点 **3D** 回到整板斜视。
3. 搜索 `U4`，视图会切到底面，型号为 24C02。点 **顶面** 返回正面。
4. 搜索 `R1 R10`，应得到两个位号。改为 `R1` 后只剩一项。点 **标记已焊**，首次使用时总进度从 `0 / 43` 变为 `1 / 43`。点 **撤销** 返回原状态。
5. 如果以前已练习过，进度可能自动恢复。要重新开始，可先备份该模拟板的 JSON，确认当前板名，再点 **清空进度**。

<a id="altium"></a>
## 3. 在 Altium Designer 里打开焊接页

![三栏联动操作示意](assets/workspace.svg)

图中用 U1 示意同一位号在三处的对应关系。实际内容取决于打开的工程和窗口宽度。

### 3.1 从 PCB 或原理图启动

1. 打开 AD 24.5，通过 **File → Open Project** 选择工程的 `.PrjPcb` 文件。要联动原理图，请使用完整工程。
2. 在 Projects 树中展开 Source Documents，双击目标 `.PcbDoc`。如果有多块 PCB，先让目标板成为活动文档。助手读取最近一次保存的文件，请先保存你希望包含的编辑。
3. 可选操作。先单选一个 PCB 元件，或切到原理图单选一个符号。板上按位号、原理图按来源 UID 匹配。同一符号映射多个物理通道时请手动查找。
4. 双击 **`outputs\AD-Solder\Run-AD24.cmd`**。打开 **AD-Solder.3D** 标签，等待底部的 STEP 加载计数结束。
5. 先看顶栏项目名、PCB 名和装配变体。左边显示原理图，中间是 3D，右边是清单。窄窗口会把清单放到底部。选中元件后，左边会切换到对应页并放大。

**联动边界**。助手在启动时接收 AD 的活动工程和单选信息。此后三个视图在助手标签内部联动。切到 AD 源文档修改并保存后，请激活对应板卡再运行启动器。直接关闭助手标签即可退出，其他设计标签仍可使用。

### 3.2 检查 AD 路径与手动入口

启动器优先查找运行中的 AD 24，然后检查标准安装目录。以下命令只检查文件、版本和入口，不会启动 AD。

```powershell
.\outputs\AD-Solder\Run-AD24.cmd -Check
```

看到 AD 版本和 `RunSolder` 路径，说明找到了程序文件。这个检查尚未加载板卡。安装在自定义目录时可先打开 AD，或将以下示例换成自己的实际安装路径。

```powershell
.\outputs\AD-Solder\Run-AD24.cmd -AdPath "D:\Altium\AD24\X2.EXE" -Check
```

多个 AD 实例同时运行时，请在目标 AD 中选择 **File → Run Script**，浏览到 `outputs\AD-Solder\AD-Solder.PrjScr`，展开 **Solder.pas**，运行 **RunSolder**。`AD-Solder.3D` 只是文档容器，单独双击它不会启动助手。

### 3.3 不启动 AD 的打开方式

- **独立 Windows 版**。将 `.PrjPcb` 拖到 `AD-Solder.exe` 文件图标，或启动后点 **打开工程**。Windows 版只自动读取工程目录内声明的设计文档。遇到父目录路径、绝对路径或目录联接，请核对提示。
- **浏览器离线版**。点 **工程目录** 选择专门的设计目录，或点 **打开工程** 一次多选 `.PrjPcb`、目标 `.PcbDoc` 和相应 `.SchDoc`。网页只获得你选择的文件。只把工程索引文件交给网页，通常找不到板图。
- **只有板卡**。可直接打开二进制 `.PcbDoc` 查看 3D 和清单。没有原理图文档时左栏不会出现。

<a id="uno"></a>
## 4. 用真实 UNO 工程验证三栏联动

使用 Mehdi KHALFALLAH 的 [My-Arduino-UNO-Design](https://github.com/Mehdi-KHALFALLAH/My-Arduino-UNO-Design/tree/d0ec36bfc839593b0354060bf075f7a49a5283ae) 公开工程，固定提交 `d0ec36bfc839593b0354060bf075f7a49a5283ae`。设计归原权利人所有。此实验仅用于软件验证，不作为生产依据。

### 4.1 准备六份源文件

在源码根目录运行以下命令。脚本只下载工程索引、一个 PCB、四个原理图，按 SHA-256 校验。再次运行会复用内容相同的文件。发现内容不同的同名文件会停止，不替换本地修改。

```powershell
pwsh -NoProfile -File .\scripts\get-example.ps1
```

成功后打开 `work\project\28_Pin Project V1.1.PrjPcb`。脚本还会在 `work\uno.PcbDoc` 放一份相同板卡供测试使用。要看三栏联动，请打开工程目录内的项目。

如果无法访问 raw.githubusercontent.com，可从上面的固定提交下载 ZIP。在 `Design Files/28_Pin Project V1.1/` 找到下列文件并复制到新建的 `work/project/`。保留方括号、空格和原文件名，再运行一次脚本校验并准备测试副本。网页无需脚本，可直接多选以下六个文件。

```text
28_Pin Project V1.1.PrjPcb
28Pins_Project_1.1_PCB.PcbDoc
[01] - COVER PAGE.SchDoc
[02] - BLOCK DIAGRAM.SchDoc
[03] - 28PINS SHEMATIC.SchDoc
[04] - REVISION HISTORY.SchDoc
```

### 4.2 看结果是否正确

工程索引还引用了一些不参与此实验的库和输出文件。AD 可能报告缺少引用或无效多边形。不要为了运行助手而保存对原板的修改。打开板卡，选择基准板，再启动助手。

| 检查位置 | 首次载入且没有历史进度时的预期 |
| --- | --- |
| 左上方原理图选择框 | 共 4 页，优先选择第 3 页主电路图 |
| 左下角关联数 | 未选中元件时为 106 / 106 件 |
| 右侧清单 | 清除筛选、勾选合并同料后为 37 组 / 106 件 |
| 基准板进度 | 待焊 96，不装 10，已焊 0 |
| 板图下方 | STEP 95、AD 轮廓 1、估算 0、焊盘 323 |

**95 是使用 STEP 的元件数**。同一模型可以用于多个元件。这块板有 22 个不同的 STEP 模型。有些对象只有焊盘，不会显示成独立的 3D 元件。

### 4.3 依次完成四个动作

1. **从清单查原理图**。搜索 `R1`，应只匹配 `R1`，可看到 `100K R` 和 `R0805`。左侧原理图出现橙色框，板上高亮对应位置。按 `Z` 或点准星放大。
2. **从板图反查**。点 **重置筛选**，搜索 `U2`，观察 ATMEGA16U2-AU 的位置。按 `F` 显示整板。点击 3D 上的芯片，核对下方位号与原理图。点 **焊盘** 查看引脚编号和网络。
3. **区分整组和单件**。清空搜索，保持 **合并同料**。找包含 `U4` 至 `U7` 的一组，点行文字预览四件，再点板图下方的单个位号。此时只标记一件。撤销后点全组再标记，检查是否增加四件。练习后撤销。
4. **切换装配变体**。选择 `FIXED 5V`，查找 `R26` 并确认“不装”。切至 `5V/3V3`，查看 `Y1` 的替代料说明。两种变体均为 92 件可焊、14 件不装。切回基准板，可焊总数恢复为 96。

<a id="controls"></a>
## 5. 旋转、定位和实际焊接

### 调整焊接界面

1. **给 PCB 腾空间**。点顶栏 **放大 PCB**，或在搜索框外按 `M`。板图占满可用宽度，保留当前视角、选中位号和焊接按钮。点 **还原布局**、再按 `M` 或按 `Esc` 返回。只想放大元件时，用滚轮或按 `Z`。
2. **调整侧栏**。左右拖动原理图、清单和 PCB 之间的灰色分隔条。窄窗口的清单改在下方，上下拖动调高度。双击分隔条恢复该栏默认大小。也可以按 `Tab` 选中分隔条，用方向键微调，按住 `Shift` 加大步长。
3. **放大文字和按钮**。在 **布局 → 界面缩放** 选择 80% 到 200%。例如先选 125%，再按需收起 **原理图** 或 **元件清单**。按 `/` 可重新显示清单并进入搜索框。
4. **恢复初始状态**。点 **布局 → 恢复默认布局**，界面回到 100% 并恢复默认分栏。缩放比例和拖动后的尺寸保存在本机。重新打开工程会显示可用侧栏。调整布局不改工程和已焊记录。

### 查看和标记元件

| 动作 | 操作 | 如何确认 |
| --- | --- | --- |
| 任意旋转 | 板图上左键拖动，或 `Shift` 加右键拖动 | 角度连续变化，能从顶面翻到底面 |
| 连续观察 | 点画布左下角 **自动旋转** | 再点一次或开始拖动即停止 |
| 小角度微调 | 点画布左下角的四个方向按钮 | 每次绕屏幕轴旋转 15° |
| 平移和缩放 | 右键或中键拖动，滚轮缩放 | 以光标所在位置为缩放中心 |
| 回到已知方向 | 点 **顶面**、**底面** 或 **斜视** | 顶视 0°，侧视 90°，底视 180° |
| 只看平面 | 点 **2D** | 左键拖动变成平移，按 **3D** 恢复斜视 |
| 在当前朝向下看整板 | `F` 或右下角适应整板按钮 | 还原平移和缩放，保留观察方向 |
| 放大所选元件 | 双击元件或 `Z` | 该元件成为视图中心 |
| 调整原理图 | 左栏滚轮缩放、拖动平移，顶栏适应整页 | 左右两个视图的缩放互不干扰 |
| 查找和切换 | `/` 聚焦搜索，`←` / `→` 切换上一项或下一项 | 搜索框中输入时先点一下清单再用快捷键 |
| 记录和恢复 | `空格` 切换已焊，`Ctrl+Z` 撤销，`Esc` 取消选择 | 观察清单勾选与进度数字 |

**建议按板面和料号分批焊接。** 先核对实际装配版本，选择 **顶层** 或 **底层**，再选 **待焊** 和元件分类。相同料值、封装、料号、类别和不装状态可以合并。双面模式下同一组可能跨面，整组勾选前务必确认位号范围。需要逐件操作时取消 **合并同料**。

- 搜索 `R1` 会精确匹配。搜索 `R1 R10` 或 `R1,R10` 可以同时筛选两个位号。普通关键字可匹配封装、料号、值、描述和网络。
- 橙框标出正在查看的元件。悬停是临时预览，单击锁定。顶部 **已焊高亮** 会把已焊件标绿。选 **已焊暗色** 可压暗已焊件，方便找漏焊。选 **已焊原色** 可查看原模型颜色，保留清单勾选和板图进度提示。外观设置仅保存在本机，不改焊接记录。
- 试着在 UNO 基准板上选择 **电感 / 磁珠**，点磁珠组，再点下方 `FB2` 和 **标记已焊**。清单应显示 `1/3`，左侧仅 FB2 带已焊底色。切换高亮或暗色，再按 **撤销**，确认进度恢复。原理图中对应多个物理位号的共享符号不单独标记已焊。
- 点 **图层** 可切换丝印、表层走线、辅助位号、显示不装件或淡化未选模型。
- **清单筛选**和**模型显示范围**分别控制右侧清单与画布。清单只剩一项但板上仍有很多元件时，可用 **淡化未选模型**。看不到元件时先将模型范围设回 **全部元件**。
- **估算封装**只能帮助找位置。替代料可能沿用基准板外形。二极管方向、LED 极性、电解电容正负极、IC 的 1 脚和连接器方向都要对照实物、数据手册和正式 BOM。

<a id="progress"></a>
## 6. 保存、换电脑和交接

助手按 PCB 文件内容和装配变体区分进度。AD 标签与同目录独立版使用同一 WebView2 本地存储。不同浏览器、用户配置或程序目录可能各自保存。旧浮窗的 `.solder-progress` 不会自动迁移。切换前请先做备份。

| **导出**菜单 | 包含内容 | 适合用途 |
| --- | --- | --- |
| 备份进度 · JSON | 当前板卡标识、当前变体对应的已焊位号 | 下次继续或换电脑 |
| 清单与进度 · CSV | 位号、分类、料值、封装、板面、状态、网络等 | 盘点、复核 |
| 当前板图 · PNG | 当前板面、视角和高亮标记 | 记录元件位置 |
| 原理图与板图 · PNG | 当前原理图和板图并列 | 给同事标注，需已载入原理图 |
| 离线焊接页 · HTML | 图纸、模型、当前进度及查看器 | 无需 AD 的离线交接，含完整设计信息 |

**做一次恢复演练**。先用练习板选中 `R1` 并标记已焊，导出 JSON。撤销后选择 **导出 → 导入进度…**，选刚才的文件。核对提示中的位号数量再确认，查看 `R1` 是否恢复。

- 导入会替换当前板卡的记录。恢复前先备份现有进度。每个装配变体单独备份。
- 修改或重新保存 PCB 后文件内容可能变化，旧备份会被拒绝。请回到完全相同的 PCB 文件和装配变体，或按 CSV 人工核对。不要手改标识绕过校验。
- 页面优先读取当前浏览器里已有的同板记录。验证离线 HTML 中的交接进度时，使用未载入过该板的新浏览器配置。
- 云盘同步、清缓存、重装和移动程序前先备份。反馈问题时请勿发送客户图纸、私有 BOM、完整 HTML 或未脱敏的进度文件。

<a id="help"></a>
## 7. 排查常见问题

| 现象 | 建议按顺序检查 |
| --- | --- |
| 解压后找不到 EXE | 下载的是源代码。先从根目录运行 `Build-Windows.cmd`。构建成功后再找 `outputs\AD-Solder\`。 |
| 窗口闪退、找不到 pwsh 或 npm | 在根目录打开终端，逐个运行第 1 节的版本检查。用 `pwsh -NoProfile -File .\scripts\setup.ps1` 查看第一条报错。 |
| 脚本被系统策略拦截 | 先核对来源和脚本内容。请遵守本机策略或找管理员批准。仅体验网页可用第 1 节的 npm 命令。无需关闭安全策略。 |
| npm 或 NuGet 下载失败 | 检查网络和相应软件源是否可达。确认解压目录可写。已有依赖版本不匹配时换新目录构建，保留自己的原工程。 |
| 只看到 AD-Solder.3D 启动说明 | 关闭该标签，先让目标 PCB 成为活动文档，再从 `Run-AD24.cmd` 进入。运行 `-Check` 确认 AD 版本。检查 WebView2 Runtime 和 .NET Desktop Runtime。 |
| 弹出单独窗口 | 双击 EXE 会启动独立模式。需要嵌入标签时请用 `Run-AD24.cmd` 或从 AD 运行 `RunSolder`。 |
| 主电路图没有显示 | 确认载入了 `.PrjPcb` 及对应 `.SchDoc`。检查 **布局 → 原理图**、左上角页码、缺页提示与关联数。只有封面页时不要按未核实的高亮焊接。 |
| 板面看起来是平的 | 点 **3D**，将模型范围切回 **全部元件**，等 STEP 载入结束，再点自动旋转。只有焊盘或估算件时检查源工程是否嵌入了 STEP。 |
| 视角不动或画布黑屏 | 先确认鼠标在板图区，并退出 2D。用内置示例检查 WebGL 2。独立版失败时可在 Edge 或 Chrome 直接打开离线页作对照。 |
| 进度突然变成 0 | 核对文件版本、装配变体、程序位置和浏览器用户配置。用对应 JSON 备份恢复。 |
| 移动目录后打不开标签 | 关闭助手，在新的源码根目录运行 `npm.cmd run build:native`，使用新生成的脚本。若只有部分程序文件，请重新完整构建。 |
| STEP 失败或 WebView2 异常退出 | 先保存源设计。只关闭焊接页，再用公开样板复现。记录系统版本、应用版本、模型计数、退出码和首条错误。出现估算或缺页时以 AD 原始设计为准。 |

Windows 版只自动读取本地工程目录内的设计源文件。当前代码对工程索引、单板和一次导入的设计源文件总量分别设有 8 MiB、256 MiB 和 300 MiB 的上限。板卡需有有效板框和唯一位号。复杂多通道设计、外部模型、特殊开槽和变体替代封装尚需人工核对。

如果要报告问题，请在 [Issues](https://github.com/afar64/AD-Solder/issues) 中说明以下信息。

```text
系统、AD 版本及安装方式
入口（AD 标签 / Windows 独立版 / 浏览器）
所用工程（内置模拟板 / 公开 UNO / 已脱敏的最小复现）
点击步骤、实际结果和预期结果
关联数、STEP 数、估算数、首条报错和退出码
```

<a id="verify"></a>
## 8. 开发者构建与验证

所有命令均从源码根目录运行。首次安装请用干净副本。完整构建前关闭对应版本的助手标签与 EXE。需要保留焊接进度时先导出 JSON。

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build:windows
npm.cmd test
npm.cmd run smoke
pwsh -NoProfile -File .\scripts\get-example.ps1
npm.cmd run test:project
npm.cmd run test:windows
pwsh -NoProfile -File .\tests\windows.ps1 -ExerciseRetry
```

| 命令 | 主要检查 |
| --- | --- |
| `npm.cmd test` | 位号、分组、变体、进度、原理图输入、翻面和缩放数学 |
| `npm.cmd run smoke` | 内置模拟板、画布变化、左键及 Shift 右键旋转、标记、撤销、PNG |
| `npm.cmd run test:project` | UNO 的 STEP 几何、原理图、3D 选取、五档窗口宽度、CSV、JSON 和离线页重开 |
| `npm.cmd run test:windows` | 独立 WebView2 载入 4 页、106 件关联、95 件 STEP，并从约 41° 拖动到 139° |
| `-ExerciseRetry` | 在独立的测试副本里让一次原理图读取和一次模型读取失败。核对重试次数、恢复后的全部计数和翻面 |

浏览器测试默认使用已安装的 Chrome。要改用 Edge，可在当前终端执行 `$env:BROWSER_CHANNEL = 'msedge'` 后运行测试。启动器路径检查不等价于 AD 内验收。

**AD 内手动验收**。使用公开副本，分别从板上单选 `U2` 和原理图第 3 页单选 `R1` 后启动助手。核实三处高亮，拖到板底，再切回 PCB 和焊接页。重复运行启动器应只保留一个助手。关闭焊接标签后确认设计文件没有被保存或更改。

**原生选择与进度回归**。仅在无个人修改的公开样板副本上运行 `node scripts/native.mjs --verify`，再从 AD 加载 `work/ad-test3/VerifyAD.PrjScr` 并执行 `Solder.pas > VerifySolder`。它会操作 AD 文档视图并读写测试板旁的进度文件。检查本次更新的 `work/project-check3.log` 末行是否为 `PASS`。不要在生产工程中运行这个测试入口。

**已知稳定性限制**。在开发机器上，默认调度下偶发 WebView2 渲染进程退出和 Node 的 WebAssembly 越界。隔离的 Windows 转换器及原理图解析均有一次失败重试。曾仅限制测试子进程使用逻辑 CPU 0–7 后通过完整回归，未确认根因，应用不会自动改变 CPU 设置。通过单次回归不能保证任意工程或环境稳定。

[返回项目主页](../README.md) · [贡献指南](../AGENTS.md) · [许可与来源](../THIRD_PARTY_NOTICES.md)
