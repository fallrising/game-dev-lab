# TASKS — 可領取任務看板

領任務前先讀 `AGENTS.md` 與 `framework/goal-charter.md`；
領取格式與 PR 流程見 `CONTRIBUTING.md`。並行按結構塊
拆分、檔案不重疊；整合 / 驗收串行。完成後把任務移到
「已完成」並附證據連結（截圖 / 預覽 URL / 測試輸出）。

## 進行中

### [ ] MR Video Lab · E0 即時人像與換景
- Codex 於 2026-12-31 領取，分支 `task/mr-video-e0`。
- 目標為完成[獨立的換景試稿台](experiments/mr-video/README.md)並提供本機影片重播。
- 驗收採 iPhone 13 Pro Max 720p ≥20 FPS、靜止邊緣可接受及 10 秒樣片，桌面預驗分開記錄。
- 範圍含 experiments/mr-video、素材登記及進度索引。依賴免費模型、WebGL、可用相機與真機觀感驗收。

## 待領取

### [ ] 衣物紋理與褶皺升級
- 目標：中式衣物加布紋 / 褶皺陰影，肩頸縫隙與圍裙
  僵硬、襦裙側開、頭巾盔感修正。
- 驗收：近景截圖對照基準圖，衣物讀得出時代感與布料感；
  權重和 = 1 測試通過。
- 檔案範圍：衣物函數（paper-doll-3d / 村莊內嵌版同步）
- 依賴：無

### [ ] 敵人受擊硬直與預警合併進村莊
- 目標：試稿台已完成（紅圈預警填滿出手、前搖命中打斷、
  硬直後仰滑行），合併進村莊最新版東山道敵人。
- 驗收：村莊實測截圖 + 狀態機日誌；連段可打斷前搖；
  用戶實機手感回饋。
- 檔案範圍：`experiments/combat/enemy.html` → 村莊新版 HTML
- 依賴：無（試稿台手感未驗，合併後一併驗）

### [ ] 2.5D 版望雲村（同數據換渲染層）
- 目標：同一套村莊數據（建築 / NPC 作息 / 任務）以
  固定俯角 HD-2D 渲染全村，室內沿用剖面形態。
- 驗收：與 3D 版任務鏈共用命令日誌可互讀存檔；
  中階手機幀率量測達標。
- 檔案範圍：新建 `experiments/shushan-village/village-2d5-v2.html`
  （舊 village-2d5.html 為早期驗證）
- 依賴：建築層可先行——參數化像素建築工坊已試產江南民居（圖集商用授權黃燈，正式用前確認或換自製圖集）

### [ ] 其他 LLM Agent 接手實測
- 目標：找一個未參與過的 Agent，只給 AGENTS.md 入口，
  領一塊任務並通過驗收（goal-charter 協作組）。
- 驗收：該 Agent 產出 PR / 預覽並通過審查；卡點回寫
  handover.md。
- 檔案範圍：文件回寫，不動遊戲碼
- 依賴：AGENTS.md / CONTRIBUTING.md / TASKS.md 就位（本批）

### [ ] 商店庫存與任務標記
- 目標：商店加庫存上限；室內 NPC 頭頂任務標記；
  採藥改野外採集點。
- 驗收：node 真跑買賣 / 任務鏈 + 截圖標記可見。
- 檔案範圍：村莊最新版 HTML
- 依賴：無

### [ ] 手機性能實測
- 目標：中階手機實機幀率 / 載入時間量測，LOD 自動
  降級驗證（現約 620k 三角、總下載約 15MB）。
- 驗收：量測數字寫入 `framework/perf-optimization.md`；
  樹木貼圖分級（1024/256）若需要一併落地。
- 檔案範圍：perf 文件 + 資產壓縮腳本
- 依賴：實機（用戶或 BH）

### [ ] 開源拆解第二波
- 目標：補知識樹缺口 — sandbox 世界生成（Veloren）、
  波次導演（Mindustry）、室內 / 生活作息、音訊、HD-2D。
- 驗收：cases/ 新增拆解並與 index / WBS 互連；只學
  思想不抄碼（授權紅線）。
- 檔案範圍：`framework/cases/`、`framework/open-source-games-index.md`
- 依賴：無

## 等用戶決定
- [ ] 實機手感驗收（移動 / 相機 / 戰鬥 / 對話）— 用戶親自
- [ ] UI 面板視覺接受度拍板
- [ ] 本批文件對齊 v17 後推 GitHub（每次推送需批准）
- [ ] 放置原型節奏試玩回饋（離線 80%/一角色一工/無轉生已拍板，單機原型已部署）
- [ ] 人物辨識層臉部/身形再拉開（唐明六人物仍不滿意）
- [ ] 生成工廠（Scenario / Tripo / Meshy）— 擱置，先不花錢
- [ ] BH 試玩回饋處理（v8 已發 BH 的 Muse）

## 已完成（節錄）

### [x] 望雲村 V3 場景、人物與音樂複驗
- 2027-01-01 Codex 完成開發與雲端複驗。範圍為正式遊戲、測試、素材與知識樹。
- 用同機位和玩家路線重驗取水、井與攤車、室內出口和對話，保留三種結局。[V3 巡場與複驗](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/REVIEW-V3.md)。
- [完整驗收與效能比較](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/QA-V3.md) ｜ [PR #7](https://github.com/fallrising/game-dev-lab/pull/7)。保留玩家與實體裝置複驗。

- [x] 2027-01-01 Codex 接續 `task/wangyun-playtest-fixes`，望雲村借燈、獨奏與人物近景。[測試與通關](games/wangyun-village/PLAYTEST-FIXES.md)、[試聽](games/wangyun-village/docs/media/lantern.mp3)、[六人近景](games/wangyun-village/docs/img/face-compare.webp)。真人試玩待複驗。
- [x] 望雲村正式版 V2 試玩修復、遊戲內手冊、繁體字型、配音、三結局及收支模擬。[證據與真機複驗清單](games/wangyun-village/PLAYTEST-FIXES.md) · [設計案例](framework/cases/wangyun-playtest.md)
- [x] 望雲村正式版：試玩報告 11 項修復、新區域石匠村（證據見 `games/wangyun-village/PLAYTEST-FIXES.md`）
- [x] Video VFX Lab 與通用 Cloudflare 臨時站工具（Codex，2026-12-31，`task/video-vfx-lab`）。[可重跑的離線驗收與限制](experiments/video-vfx-lab/VALIDATION.md)
- [x] v17 封套利 + v16 NPC 配音 + v15 直式修復、放置原型、像素工坊試產（9c1c453）
- [x] v14 後處理（Bloom/GTAO/SMAA）+ Tempo 儀表板（e8254f2）
- [x] v13 戰鬥數值接線（武器/防禦/真氣/前搖）+ fetch-assets 新克隆修復（1b4d323）
- [x] v12 最終整合（性能資產 + UI 視覺 + 野外敵人 + 收尾修）
- [x] v11 商店買賣 + 沈大夫 / 阿錘任務鏈（obsolete 五態落地）
- [x] v10 UI 四欄接進村莊且生效（命令日誌）
- [x] v9 六間室內；v8 中式換裝 / 動物 / 戰鬥 / 環境音
- [x] 性能優化：下載 47.7MB → 15.2MB，CDN 本地化
- [x] 交接文件 handover.md + 大目標 goal-charter.md
