# 制作与分发记录

- 大厅主画面与中文题字为本项目单独生成的全幅手绘作品。内置 ImageGen 制作，分别保存为 [原画](../public/art/cover.webp) 与 [字标](../public/art/wordmark.webp)。字标带透明通道，布局和界面文字在 HTML 中实现。
- 四种地表与一张织物纹理分别为 [片麻岩](../public/art/gneiss.webp)、[风积雪](../public/art/firn.webp)、[冰川](../public/art/ice.webp)、[冰碛](../public/art/moraine.webp)、[防撕裂尼龙](../public/art/shell.webp)。[补给与装备图集](../public/art/tools.webp) 为透明背景的 4×4 图集。均由本项目通过内置 ImageGen 制作并转码为 WebP。材质不包含场景或角色视图。
- 远征地形由 [生成程序](../scripts/mountain.ts) 离线合成，再由 [浮雕脚本](../art/relief.py) 烘焙法线、积雪与天空可见度，结果为 [高度](../public/art/massif.bin)、[浮雕](../public/art/massif.webp) 与 [天光](../public/art/massif-open.webp)。运行 `npm run relief` 可重建。场景由 [Three.js 渲染代码](../src/scene/world.ts) 装配。
- 近景模型全部自己建模。`art/` 内是 Blender 5.2 无界面脚本，先雕刻高模，再把法线、遮蔽和颜色烘焙到低模。包括 [岩石](../art/rocks.py)、[冰塔与冰壁](../art/ice.py)、[帐篷与营地物件](../art/camp.py)、[登山者](../art/climber.py)、[手套与袖管](../art/gloves.py)、[冰镐与随身工具](../art/tools.py)、[救援直升机](../art/helicopter.py)。执行 `art/build.sh rocks` 可重建单项，输出到 `public/models/`，共约 15.3 MB。
- 大厅字标由 [字标脚本](../art/wordmark.py) 用距离场计算倒角、凿痕和积雪。三张模式卡片中，联机与撤离取自本作引擎画面，单人取自本项目原画。
- 标题用 Noto Serif SC Black，数字用 Barlow Semi Condensed，均为 [按界面用字裁剪](../art/fonts.sh) 的 OFL 字体，声明随包分发。
- 独立声源用 Sound 制作。包括 [开场配乐](../public/sound/drift.mp3)、[山风](../public/sound/ridge.mp3)、[冰雪脚步](../public/sound/boots.mp3)、[面罩呼吸](../public/sound/breath.mp3)、[冰镐与冰裂声](../public/sound/iceaxe.mp3)、[旋翼](../public/sound/approach.mp3)。山风经过低频处理和循环接缝混合，飞行声经过滤波及增益调整。游戏按场景、风速、步伐和呼吸状态混音。界面短按音由代码生成。
- [制作提示词](asset-prompts.json) 保留了采用的图像和声音说明。制作过程文件、音频续写状态与认证信息不属于仓库或发行包。
- `docs/original/` 是对参考体验的独立评测截图。只供评测对比，不是可提取的游戏资产，不进入静态包。未采用原作的代码、美术或录音。

第三方依赖的版本见 [锁文件](../package-lock.json)，客户端分发的 Three.js 保留其 [MIT 声明](../public/third-party.txt)。没有远程字体请求，也没有第三方模型。B 站提供的 JS SDK 在宿主中异步加载。
