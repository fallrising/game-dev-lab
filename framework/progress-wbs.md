# 開發進度 WBS（工作分解結構）

## 望雲村 V3

正式版工作包覆蓋挑水循環、職業動作、人物近照、局部遮擋、門外院景和原創配樂。實體裝置效能與玩家觀感仍待驗收。詳見[V3 巡場與複驗](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/REVIEW-V3.md)。

> 用戶需求（2026-12-27）：多層 mermaid 圖由粗到細，像 UML 一樣全局到細節；
> 以項目經理角色管理，避免一路走到底不回頭補分支、有的做到底有的沒動工。
> 術語：這叫 **WBS（Work Breakdown Structure，工作分解結構）**；
> 配套還有 mindmap（心智圖）、flowchart（流程/依賴）、gantt（時程）、
> classDiagram（UML 類別圖，系統結構）。狀態標記：✅完成 🔄進行中 ⏳未動工 ⚠️粗糙待細化。

## L0 全局

```mermaid
mindmap
  root((遊戲開發實驗與品質升級))
    RPG底層架構
      劇本層
      系統層
      世界層
      表現層 3D/2.5D/2D
    蜀山村莊
      地圖結構塊
      紙娃娃
      室內
    既有遊戲
      金毛小島
      長安星圖
      齒輪與咒文
      曼谷午餐保衛戰
    知識與技能
      素材庫/知識樹
      製作規範/選擇器
      外部案例調研
    基礎設施
      GitHub/Cloudflare
      帳號/發布
      多AI協作組織 ⏳
```

## L1 分支進度（防走偏總覽）

```mermaid
flowchart LR
  A[遊戲開發] --> B[RPG底層 🔄]
  A --> C[蜀山村莊 🔄]
  A --> D[既有遊戲 ⚠️]
  A --> E[知識技能 🔄]
  A --> F[基礎設施 ✅]
  B --> B1[操作鏡頭模板 ✅]
  B --> B2[事件日誌/日程 ⏳]
  B --> B3[戰鬥系統 ⏳]
  B --> B4[存檔 ⏳]
  C --> C1[建築生成器 ⚠️]
  C --> C2[道具密度 ✅]
  C --> C3[生活層 ⚠️]
  C --> C4[紙娃娃 🔄]
  C --> C5[地面水體植被 ⏳]
  C --> C6[室內 ⏳]
  D --> D1[金毛小島 ⚠️]
  D --> D2[長安星圖 ⚠️]
  D --> D3[齒輪與咒文 ⏳]
  D --> D4[塔防 ⏳]
```

## L2 表現層實驗 · [MR Video Lab](../experiments/mr-video/README.md)

- 🔄 E0 即時換景已做[桌面預驗](../experiments/mr-video/E0-RESULTS.md)，待 iPhone 13 Pro Max 驗收。
- ⏳ 基礎對照 E1、E2，應用 E4、E3、E9，擴展 E5、E6、E7、E8、E10。詳見[決策順序](../experiments/mr-video/TEST-PLAN.md)。

## L2 蜀山村莊結構塊

```mermaid
flowchart TD
  V[望雲村] --> G[地形地面 ⏳]
  V --> W[水體 ⏳]
  V --> P[植被 ⏳]
  V --> B[建築 ⚠️ 參數化骨架有 細化缺]
  V --> H[人物紙娃娃 🔄]
  V --> AN[動物 ⏳]
  V --> PR[道具 ✅ SimReady]
  V --> T[交通 ⚠️ 牛車馬車粗糙]
  V --> EN[環境邊界 ⚠️]
  V --> IN[室內 ⏳]
  H --> H1[2D分層 v1 ⚠️ 醜]
  H --> H2[3D契約 🔄 Quaternius驗證]
  H --> H3[中式部件 ⏳ 抽卡工單]
  H --> H4[動畫庫 🔄 UAL]
```

## L2 RPG 底層與表現層

```mermaid
flowchart TD
  R[RPG底層] --> S1[劇本層 ⏳]
  R --> S2[系統層]
  R --> S3[世界層 🔄 村莊數據]
  R --> S4[表現層]
  S2 --> C1[戰鬥 ⏳]
  S2 --> C2[成長/經濟 ⏳]
  S2 --> C3[對話 ✅ 按壓推進規則]
  S2 --> C4[日程模擬 ⏳]
  S4 --> P1[3D ⚠️]
  S4 --> P2[2.5D ⚠️ 同數據已驗證]
  S4 --> P3[2D ⏳]
```

## L2 望雲村正式版（games/wangyun-village）

```mermaid
flowchart LR
  W[望雲村正式版 🔄 已合併，待實機確認] --> W1[地基 ✅]
  W --> W2[黃金切片 ✅，獨立審查七輪]
  W --> W3[世界 ✅]
  W --> W4[系統與戰鬥 ✅，手感待實機]
  W --> W5[內容/UI/聲音 ✅，試聽已錄，外放待實機]
  W --> W6[打磨與發佈 ⚠️ 幀率待實機，未公開部署]
  W --> W7[試玩修復 ✅ 報告 11 項，手感待實機]
  W --> W8[石匠村 ✅ 新區域、兩位村民、兩條支線與獨立審圖]
  W --> W9[試玩 V2 🔄 步態、劍光、聲音、鏡頭與手冊，待真機複驗]
  W --> W10[劍問歸期 ✅ 劇情、配音、繁體字型、經濟模擬]
  W --> W11[借燈 🔄 橋規分支、單琴與角色近景，待真人複驗]
```

[V2 修復證據](../games/wangyun-village/PLAYTEST-FIXES.md) · [五項設計與驗收方法](cases/wangyun-playtest.md)

## 項目經理檢查規則

1. 每週（或每次大交付後）對照 L1：哪個分支一直沒動工、哪個一路做到底。
2. 新工作先掛到 WBS 節點，掛不上的先問是不是新分支。
3. ⚠️ 節點要有細化計劃（拆分文件）才算 🔄，不能直接堆。
4. 完成定義：驗證通過（截圖/試玩）+ 推 GitHub + 更新本圖狀態。

> 2026-12-28 用戶定案：儀表板只是展示層，不做長期託管；
> GitHub 的 mermaid WBS 是紀錄本體，持續更新；展示平台可換，
> CF 匿名臨時部署維持，過期重部署即可。

## L2 獨立短片實驗

- ✅ [Video VFX Lab](../experiments/video-vfx-lab/README.md) 提供合成素材、遮罩、手工劍軌、兩種場景、半速對照與壓縮包。[離線驗收摘要](../experiments/video-vfx-lab/VALIDATION.md)
- ✅ [臨時靜態站](../scripts/cf-temporary/README.md) 已驗本機 Worker 與發布前檢查。新工具這一輪未公開部署。
- ⏳ 任意片自動追劍、真機即時合成與 iOS Safari 驗收。

## L2 開源拆解（讀薄 → 讀厚，2026-12-28 第一波）

> 用戶定案：像讀書先掃描讀薄（索引+覆蓋地圖），再讀厚（深拆缺口）。
> 索引與接手順序：[open-source-games-index.md](open-source-games-index.md)；
> 每款 case 在 `cases/<slug>.md`，與索引互連，其他 agent 可接手。

```mermaid
flowchart TD
  OS[開源拆解 🔄] --> IDX[索引 173款/17類 ✅]
  OS --> W1[第一波掃描 ✅ 8款已掃描]
  OS --> W2[第二波深拆 ⏳ 覆蓋空白格]
  W1 --> K[Kandria RPG 🔍已掃描]
  W1 --> T[OpenTTD 模擬 🔍已掃描]
  W1 --> CB[Citybound 微觀模擬 🔍已掃描]
  W1 --> M[Mindustry 塔防 🔍已掃描]
  W1 --> CD[Cataclysm DDA roguelike 🔍已掃描]
  W1 --> MS[Minosoft 沙盒 🔍已掃描]
  W1 --> F[Frogatto 平台 🔍已掃描]
  W1 --> WN[Wesnoth 回合策略 🔍已掃描]
```
