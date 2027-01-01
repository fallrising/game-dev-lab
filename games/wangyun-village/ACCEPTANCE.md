# 望雲村：品質標準對照表

## V3 驗收界線

[完整驗收與效能比較](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/QA-V3.md) ｜ [測試輸出選錄](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/QA-V3.txt) ｜ [同局有聲實錄](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/walk-v3.mp4) ｜ [推車與汲水補拍](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/cart-v3.mp4)

初巡 1,344 個機位及 140 個沿牆機位。兩個梅樹盲點定點複驗後超過 70%。井、攤、推車四向測試中人形最少 77.4%，道具最少 85.2%。保留兩村 0.8 米疑似隱形牆、實牆穿入時的整體退讓與臨近重疊問題。

[V3 巡場與複驗](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/REVIEW-V3.md)列出本輪測量和缺口。[工作審查](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/WORK-V3.md)、[人物近照](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/FACES-V3.md)和[配樂及試聽](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/AUDIO-V3.md)分別記錄動作、造型與聽感。清晰度、精緻度、表情與工作姿勢要分開看。下表保留歷史驗收，尤其整件淡出、角色盲配和室內白光須以 V3 重新判讀。

- 雲端 Chromium 只驗證可重播性和畫面樣本。1080p 60 FPS、中階手機 30 FPS、手把、喇叭、耳機和觸控延遲未簽收。
- 每個新版本須同時看主角可見像素與道具覆蓋像素。八間房的門洞射線測試只證明有網格，仍需日夜轉頭確認曝光與接縫。

對照 [BRIEF.md](BRIEF.md) 第 4 節逐條列證據。狀態只有三種：

- **達標**：有測試、量測或畫面作證，可以照「怎麼查」重做一次。
- **待實機驗證**：程式做了，但容器裡沒有真的顯示卡、喇叭、手把或手機，不能說它合格。
- **未達標**：還沒做到，寫明原因。

畫面類都附固定機位截圖：`npm run build && npm run shoot`，輸出到 `shots/`。下表只寫檔名。

## 畫面

| 標準 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 環境光、跟隨玩家的級聯陰影、環境遮蔽、霧、bloom、調色、抗鋸齒 | 達標 | `src/render/gfx.ts`（後處理）、`sky.ts`（天光與時段）；`scene_village_plaza_low_7` |
| 至少三個時段，夜裡燈籠和窗光是主角 | 達標 | `scene_village_gate_6_2`、`_18_4`、`_21`；`scene_village_inn_front_20_5` |
| 牆、瓦、木、石、布有法線與粗糙度變化，近看有磨損，遠看不重複 | 達標 | 28 層材質各有顏色與法線粗糙貼圖（`render-data.test.ts`）；`room_*`、`scene_village_shrine_16_5` |
| 場景有前中後景與焦點，建築有生活痕跡，植被有群落 | 達標 | `scene_village_*`、`scene_trail_*` |
| 主角、村民、敵人精緻度一致，敵人有骨架與動畫 | **未達標** | 全部都有骨架與動畫、輪廓可辨；但人物是以 MakeHuman 基模加自製衣髮做成的**替代品**，臉、髮際與布紋已重做成一致的工筆畫風，衣襬不再撕裂（`robe.test.ts`），手指近看仍簡化。V2 已修握鑿、握錘、狼毛、馬尾與穿模，見[近景對照](docs/img/fix-actors.webp)。本輪補做 22 張臉與換裝一致性，見[六人新舊近景](docs/img/face-compare.webp)與[無字轉側](docs/img/face-turn.webp)。人工辨人與最終美術評等仍待驗 |
| 動作有混合、腳不滑步、有視線與呼吸 | 達標 | `node tools/slide.mjs`：貼地影格的滑動中位數：慢走、跑、鎖定側移 0，鎖定後退 0.06 公尺／秒（落地時把腳釘住） |
| 風、水、炊煙、落葉、飛鳥、布料 | 達標 | `npm run clip`；`scene_village_street_10_rain` |

## 戰鬥

| 標準 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 輕重攻擊、閃避、格擋、精準格擋、鎖定、四種劍意 | 達標 | `battle.test.ts`「招式三段與取消」「防守」「四種劍意用途不同」 |
| 三段資料、150 毫秒緩衝、取消時機寫清楚 | 達標；打中之後按的下一招不會過期 | `data/moves.yaml`；`battle.test.ts`、`feel.test.ts`「命中的節奏」 |
| 敵人用姿態、聲音、地面提示預告；受擊硬直、擊退、削韌；不重疊、不圍毆 | 達標 | `battle.test.ts`「敵人」、`telegraph.test.ts`（預警貼地、遇崖就停、石階上連續）；`boss_*`、`fight_blade` |
| 四種以上普通敵人，一名兩階段頭目 | 達標 | 刀客、弓手、霧狼、野豬、霧傀、石敢；頭目陸聽雪。`data.test.ts`「規格下限」 |
| 頓幀、鏡頭、音效、粒子、受擊動畫；可調低震動與閃光 | 做了，手感**待實機驗證** | 輕重分級寫在 `src/feel.ts`，`feel.test.ts` 量鏡頭收放；設定面板 `panel_opt`；命中格由 `tools/strike.mjs` 量刀尖位置校準 |
| 裝備、屬性、等級影響實戰，面板與實際一致 | 達標 | `core.test.ts`「單一傷害公式」，大樣本平均誤差在 1.5% 內 |

## 世界與內容

| 標準 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 主線有起承轉合與有後果的選擇 | 達標 | 三種結局：斷劍、守劍、同守。`story.test.ts`「主線」 |
| 原有三條任務加三條以上支線，各有兩種以上結果 | 達標 | 八條支線。`story.test.ts`「支線」、`mason.test.ts` |
| 村民依時辰生活、避雨；台詞反映時段、進度與所作所為 | 達標 | `world.test.ts`「村民作息」 |
| 主要建築可進入，室內同標準 | 達標 | 七處室內（客棧兩層、鐵匠鋪、藥鋪、雜貨、祠堂、王家、老農家）；`room_*`、`scene_inn1_*`、`scene_shrine_hall_10`；牆材、隔間、燈具逐間不同；出口規則一致（`doors.test.ts`）。村西空屋與貨郎倉房刻意上鎖 |
| 藏幾處角落，用景物引導 | 達標 | 山泉石壁、懸崖祈福欄、枯松、雨天柳樹下；地圖不標，只標任務去處 |

## 操作與 UI

| 標準 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 鍵鼠、觸控、手把都能從頭玩到尾 | 達標，手把**待實機驗證** | `npm run play`、`-- --touch`、`-- --portrait`（直拿手機）、`-- --pad`。手把是用程式模擬 `navigator.getGamepads()`，不是真手把 |
| 相機遮擋、平滑、鎖定構圖 | 做了，手感**待實機驗證** | 本輪 [32 個問題機位](docs/SCENERY-REVIEW.md)均露出至少 75% 的主角，室內另測 2,880 條視線。先前 `npm run camera` 全域 1,344 個機位只有 1 個完全看不到。`camera.test.ts` 守住俯仰範圍、距離、鎖定與對話取景；`boss_*` 與頭目短片 |
| HUD 退到最少；全部面板共用水墨元件；裝備欄 3D 紙娃娃 | 達標 | `panel_*`、`hud_dawn`；`npm run layout`：1,880 種組合，含手冊四頁與捲到底，沒有疊字、出框或按不到的按鈕；直式 390×844 另有版位，見 [PLAYTEST-FIXES.md](PLAYTEST-FIXES.md) 第 2 項 |
| 對話按鍵推進、不自動消失、手機點按只關對話 | 達標 | `tools/playthrough.mjs` 全程照此操作 |
| 標題、引導、存讀檔、死亡重試、結局、製作名單與署名 | 達標 | `title`、`panel_save`、`ending_*`；名錄由 `render-data.test.ts` 核對外部來源 |

## 聲音

| 標準 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 區域與時段環境音、依材質的腳步、戰鬥與 UI 音效、三套配樂、平滑過渡 | 做了，好不好聽**待實機驗證** | `src/audio.ts` 與 `src/score.ts` 用 Web Audio 合成，村、山、戰等情境各有單琴變奏。已檢聽[〈借燈〉](docs/media/lantern.mp3)。[正式版測試](tools/audio-live.mjs)確認觸控先出風聲再起琴、按鍵恢復、分軌試聽、人物配音及靜音 |

## 效能

| 標準 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 首次可玩下載 25 MB 以內 | 啟用文字壓縮時達標 | `npm run perf`：進村 24.02 MB（文字資源以 gzip 估算，未壓縮 25.44 MB）。已計繁體字型，未預抓語音。未啟用文字壓縮的主機會超出目標 |
| 預設視角繪製低於 300 | 達標 | `npm run perf`：40–200 |
| 實例化、KTX2、meshopt；高中低三檔與自動降級 | 達標 | `npm run perf`；設定面板 |
| 桌機 1080p 60 幀、中階手機 30 幀 | **待實機驗證** | 容器只有軟體算圖，幀率沒有意義；程式自己算的時間由 `npm run perf` 量，動作當下現編著色器由 `npm run play` 把關 |

## 試玩修復（2026-12-31）

試玩報告 11 項的逐項對照在 [PLAYTEST-FIXES.md](PLAYTEST-FIXES.md)。這輪的六個驗收條件：

| 條件 | 狀態 | 證據與怎麼查 |
|---|---|---|
| 四方向正確 | 達標 | `controls.test.ts`：真的透視相機投影，任何鏡頭角度、四種輸入 |
| 直式 HUD 可見 | 達標 | `npm run play -- --portrait` 從標題玩到結局 |
| 碰撞滑動 | 達標 | `walls.test.ts`；`npm run walls -- --zones village,trail,arena,mason` 列出隱形牆 |
| 相機遮擋處理 | 達標，手感**待實機驗證** | `npm run camera`、`camera.test.ts` |
| 時鐘節奏合理 | 達標 | `clock.test.ts`：26 分鐘走 7.8 小時，原版 25.8 小時 |
| 能走到客棧完成第一目標 | 達標 | 四種操作方式的 `npm run play` 都只看箭頭與提示走到，再繼續玩到結局 |
