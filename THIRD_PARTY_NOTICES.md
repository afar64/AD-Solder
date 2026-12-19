# 第三方组件与设计来源

AD-Solder 自有源码采用 GNU AGPL v3 或更新版本。见根目录 LICENSE。项目与 Altium、嘉立创及下列上游项目没有官方隶属关系。

## 运行时组件

| 组件 | 锁定版本 | 作者、许可或声明 |
| --- | --- | --- |
| [Altium Toolkit](https://github.com/SunboX/altium-toolkit) | 1.4.26 | André Fiedler / SunboX，GPL-3.0-or-later |
| [CircuitJSON Toolkit](https://github.com/SunboX/circuitjson-toolkit) | 1.4.7 | André Fiedler / SunboX，AGPL-3.0-or-later |
| [occt-import-js](https://github.com/SunboX/occt-import-js) | @sunbox/occt-import-js 0.0.29 | 包内附 LGPL 2.1、Open CASCADE 许可与例外条款 |
| [Three.js](https://github.com/mrdoob/three.js) | 0.183.2 | MIT |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.2 | MIT |
| [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3719.77) | 1.0.3719.77 | Microsoft，见 NuGet 包 LICENSE.txt、NOTICE.txt |

两套 Toolkit 源于 [ECAD Forge](https://github.com/SunboX/ecadforge_app)。其说明和非代码资料依各自的 NOTICE、REUSE 元数据及 CC-BY-SA-4.0 等标注处理。构建脚本会把这些组件的声明随离线页和 Windows 版保留。打开帮助中的“开源声明”可查看浏览器组件声明。

构建时 [static-occt.mjs](scripts/static-occt.mjs) 将 occt-import-js 胶水代码中的两处动态函数包装改为静态闭包。WebAssembly 文件取自锁定的包。要替换 OCCT，请从上游构建兼容版本并重新构建本项目，同时核对这两处包装、许可和回归结果。

构建与测试依赖见 [npm 锁文件](package-lock.json) 和 [NuGet 锁文件](desktop/packages.lock.json)。本仓库只发布项目源码、说明与自制演示板插图。Altium Designer、WebView2 Runtime 和 .NET 需另行取得。对外分发自行构建的程序或离线页前，请核对依赖的对应源码、可重建性、署名和许可义务。

## 交互参考与样板

- 焊接流程参考 [嘉立创 EDA 专业版焊接辅助工具](https://prodocs.lceda.cn/cn/pcb/tools-soldering-assistance-tool/)。AD 脚本开发参考 [Altium Designer 脚本示例](https://github.com/Altium-Designer-addons/scripts-libraries)。
- 内置 Aurora 演示板由 [demo.js](src/demo.js) 在本地生成，只用于教学。
- 可选的公开 UNO 样板归 Mehdi KHALFALLAH 及相应权利人所有。脚本仅在用户主动运行时，从 [My-Arduino-UNO-Design 的指定提交](https://github.com/Mehdi-KHALFALLAH/My-Arduino-UNO-Design/tree/d0ec36bfc839593b0354060bf075f7a49a5283ae) 读取六个原始文档。样板、元件模型和带板数据的导出物不随仓库发布，使用时须遵守原作者的许可。
