# 制作与分发记录

- 大厅主画面与中文题字为本项目单独生成的全幅手绘作品。内置 ImageGen 制作，分别保存为 [原画](../public/art/cover.webp) 与 [字标](../public/art/wordmark.webp)。字标带透明通道，布局和界面文字在 HTML 中实现。
- 四种地表与一张织物纹理分别为 [片麻岩](../public/art/gneiss.webp)、[风积雪](../public/art/firn.webp)、[冰川](../public/art/ice.webp)、[冰碛](../public/art/moraine.webp)、[防撕裂尼龙](../public/art/shell.webp)。[补给与装备图集](../public/art/tools.webp) 为透明背景的 4×4 图集。均由本项目通过内置 ImageGen 制作并转码为 WebP。材质不包含场景或角色视图。
- 远征地形由 [生成程序](../scripts/mountain.ts) 离线合成，确定性山脊与侵蚀采样保存在 [massif.bin](../public/art/massif.bin)。运行 `npm run relief` 可重建。场景由 [Three.js 渲染代码](../src/scene/world.ts) 装配。人物、帐篷、气象站、冰梯、近景装备和飞机均由网格、截面、支架和管线在运行时生成。不存在从参考作品中提取的模型与材质。
- 独立声源用 Sound 制作。包括 [开场配乐](../public/sound/drift.mp3)、[山风](../public/sound/ridge.mp3)、[冰雪脚步](../public/sound/boots.mp3)、[面罩呼吸](../public/sound/breath.mp3)、[冰镐与冰裂声](../public/sound/iceaxe.mp3)、[旋翼](../public/sound/approach.mp3)。山风经过低频处理和循环接缝混合，飞行声经过滤波及增益调整。游戏按场景、风速、步伐和呼吸状态混音。界面短按音由代码生成。
- [制作提示词](asset-prompts.json) 保留了采用的图像和声音说明。制作过程文件、音频续写状态与认证信息不属于仓库或发行包。
- `docs/original/` 是对参考体验的独立评测截图。只供评测对比，不是可提取的游戏资产，不进入静态包。未采用原作的代码、美术或录音。

第三方依赖的版本见 [锁文件](../package-lock.json)，客户端分发的 Three.js 保留其 [MIT 声明](../public/third-party.txt)。没有引入远程字体包或第三方模型。B 站提供的 JS SDK 在宿主中异步加载。
