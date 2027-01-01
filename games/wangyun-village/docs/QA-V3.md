# 望雲村 V3 驗收紀錄

[PR #7](https://github.com/fallrising/game-dev-lab/pull/7) ｜ [開發基準](https://github.com/fallrising/game-dev-lab/tree/2cb324337fbb99a4849683b37e01053816cbf686/games/wangyun-village) ｜ [程式提交](https://github.com/fallrising/game-dev-lab/commit/69815407c9e0804aff92d8d4682a238c9b6bdf36) ｜ [該提交的 GitHub check](https://github.com/fallrising/game-dev-lab/actions/runs/53152650903/job/164595106683) ｜ [測試輸出，含初次失敗](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/QA-V3.txt)

## 從玩家位置檢查

1. [有聲入村、工作、看門與對話，83 秒](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/walk-v3.mp4)。從東街到櫃檯再回村，按遊戲時間連續擷取。選項頁由錄製程式收起，完整劇情的存讀與選擇由下表五趟遊玩另測。
2. [近繞推車、井邊、落擔與攤位，35 秒](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/cart-v3.mp4)。補第一段沒貼近推車、跟拍時主角擋手的缺口。
3. [工作細部，61 秒](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/chores-v3.mp4)。無聲的檢查鏡頭。第一趟連續 25 秒，之後逐站換鏡位。看[逐人紀錄](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/WORK-V3.md)、[全圖照片與返修](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/REVIEW-V3.md)、[臉部與對話](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/FACES-V3.md)、[配樂與環境混音](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/AUDIO-V3.md)。

遊玩與拍攝均使用雲端 Chromium、Playwright 和建置版。通關使用[原有輸入測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/playthrough.mjs)。錄影使用[路線程式](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/route-v3.mjs)控制方向和視角，聲音取自同一次遊戲的 Web Audio 輸出。用影片解碼、畫面取樣和聲音回放檢查實際結果。這些紀錄沒有實體觸控、手把、音箱或獨立玩家的主觀驗收。

## 基本檢查與流程

- `npm run check` 最後一次通過 TypeScript、32 個測試檔共 336 項與正式建置。新測試涵蓋[桶與關節](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/water.test.ts)、[出口射線](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/threshold.test.ts)、[人臉](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/face.test.ts)、[擋土牆](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/camera.test.ts)、[聲音排程](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/audio.test.ts)、[燎原粒子](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/vfx.test.ts)。
- `npm run layout` 檢查 1,880 種畫面，0 個報錯。
- 五趟均完成存讀與命令重播核對。每趟在動作當下才編的著色器都是 0，切換時另有 2 個。直式使用 390 × 844 觸控。護燈路線在橋上收劍，取得聽溪，少一次比武。

| 指令 | 結局 | 戰鬥 | 倒下 | 重播命令 |
| --- | --- | ---: | ---: | ---: |
| `npm run play` | broken | 9 | 0 | 398 |
| `npm run play -- --pad --ending oath` | oath | 9 | 0 | 420 |
| `npm run play -- --touch --ending guard` | guard | 10 | 1 | 525 |
| `npm run play -- --portrait` | broken | 9 | 0 | 406 |
| `npm run play -- --lamp` | broken | 8 | 0 | 396 |

## 鏡頭與通行

`npm run camera` 全圖掃描使用本輪最初採用局部遮擋的建置，每區 14 點各 8 向。另有沿牆與俯仰檢查。以下保留初巡結果。多餘淡出稱為「白化開」，記錄原本已看得清人形時畫面仍改變超過一成。壞點是場景緩衝中的無效色值。兩個指標都不能取代轉身看門洞。

```text
合計 1344 個機位：看不到主角 0.1%，不到一半 0.1%，白化開 0.5%
沿牆走 140 個機位：看不到主角 0.0%，白化開 0.0%
壞點 0 處
```

初巡主角低於一半的兩個角度都在望雲村同一棵梅樹邊。八處室內各 112 個角度均達一半以上，最低為福記雜貨的 61%。後續逐個複拍和返修，沒有把定點複驗數字回填上方的全圖紀錄。預設的全圖指令只有報告結果，仍須讀出最差機位。分區細目在[原始輸出選錄](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/QA-V3.txt)。

- `npm run camera -- --edges` 32 個貼邊角度均通過，最低可見 75%。另以 `npm run camera -- --revisit --zones village` 復現梅枝，整改後原兩個角度分別由 27%、8% 到 77%、72%。
- `npm run camera -- --props --zones village` 12 組同時量人和物，判定要求人形至少 50%、道具至少 65%，轉到另一側保留至少 99%。下表是四向的最低值，每欄最低值可來自不同角度。
- `npm run camera -- --compare` 12 組。祠堂兩側六個角度最低可見 98.6%，未見多餘淡出。另六組已[檢視實牆前後](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/REVIEW-V3.md)，鏡頭真的穿入建築時仍讓整棟外殼退去。
- `npm run walls -- --zones village,mason` 完成。邊界合計 2,308 米，疑似隱形牆仍有 0.8 米，另有多處網格重疊候選，沒有標為零缺陷。原工具假定首區是望雲村，修正後明確載入兩區。

| 物件 | 主角可見 | 道具保留 | 相反側道具保留 |
| --- | ---: | ---: | ---: |
| 水井 | 77.4% | 95.0% | 100% |
| 攤棚 | 93.0% | 99.6% | 100% |
| 推車 | 87.7% | 85.2% | 100% |

## 臉與聲音

- `node tools/faces.mjs shots/faces` 與 `node tools/face-match.mjs shots/faces` 已執行。排除前一次生成的題板後重跑，24 組正側面。由看過角色的製作者判讀，結果不具獨立盲測效力。另看十張 1920 × 1080 原尺寸實拍和[眨眼片段](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/portrait-v3.mp4)。
- `npm run audio` 輸出 21 組響度、動態與峰值。含三個結局及交手。另聽前後試聽、場景、工作音效和兩段有聲實錄。
- `node tools/audio-live.mjs` 初始化後監聽太晚，曾漏掉前 1.3 秒，首筆掛接時音訊時鐘已 17.42 秒。修正量測時機後連跑兩次，首筆有效讀值為 0.412 和 0.421 秒。確認先有環境聲、再有撥弦。音量關閉、鍵盤恢復、試聽、重劈與配音皆通過。

## 首次下載與繪製

`npm run perf` 使用[同一量測方式](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/perf.mjs)，1280 × 720，高畫質，MB 以百萬位元組計。壓縮傳輸量採工具估算，未從正式 Pages 量測。V3 有兩次，表格取包含祠堂修補的末次。前次村口 214 次繪製，末次 209 次。動態 NPC 和鏡位會使數字有差異。

| 指標 | main | V3 |
| --- | ---: | ---: |
| 標題傳輸估計 | 23.77 MB | 23.02 MB |
| 首次可玩請求 | 103 | 103 |
| 首次可玩回應總量 | 25.46 MB | 24.66 MB |
| 首次可玩傳輸估計 | 24.03 MB | 23.22 MB |
| 巡完量測點的累計回應 | 27.74 MB | 26.43 MB |
| 預設村口繪製 | 187 | 209 |
| 十個固定點最高繪製 | 200 | 209 |
| 預設村口三角形 | 153 萬 | 156.4 萬 |
| 預設村口貼圖 | 39.24 MB | 39.24 MB |
| 預設村口幾何 | 38.00 MB | 38.85 MB |

[模型封裝](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/pack-models.ts)在建置時加上 deflate 檔，36 個模型解壓還原後逐位元組相符。[載入器](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/assets.ts)保留原始 GLB 回退。不支援串流解壓、資源重試及未壓縮主機可能有不同傳輸量。文件圖片與影片不進首包。

村內不含算圖的 CPU 步進平均為 30.2 → 14.0 毫秒，最久為 225.4 → 227.4 毫秒。兩輪軟體算圖同機並行的工作量不同，數字無法證明加速，更無法換算 1080p 或手機幀率。還需實機檢查 60／30 FPS、長時間發熱、觸控、音量和窄角落的穿插。

## 版本範圍

五趟遊玩、長片、臉部取樣和全量鏡頭在開發期間分批執行。燎原、語音收尾、擋土牆等後續修正按影響範圍複測。最後的整合檢查、效能、道具雙測、實牆與音訊即時量測使用最後一版程式。未在同一 SHA 重跑所有耗時路線。GitHub 的 check 與上述本機執行項目分開記錄。
