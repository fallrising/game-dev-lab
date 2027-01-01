# 望雲村 V3 人物複驗

## 判讀分開做

| 項目 | 要看什麼 | 判斷依據 |
| --- | --- | --- |
| 辨識度 | 不看姓名，轉側、換裝之後仍認得出同一人 | 正面與轉側組圖、主角三套衣著。工具只製作盲配題目與解答，不能代表玩家認得人 |
| 清晰度 | 正式對話裡眼神、嘴角與年齡紋是否分得出來 | 1080p 原尺寸、同站位與時辰，對照整個畫面和臉佔的像素 |
| 精緻度 | 斜看鼻翼、下頜、鬢角、手指與衣料，有沒有接縫、銳角或貼圖拉伸 | 裝備欄材質近照分開比，不把影棚畫面算成遊玩證據 |
| 自然度 | 視線先轉、眼瞼落下又張開、停聲時下頜回位 | 對話動態、正式模型連續 150 格的眼瞼和下頜角度，最終節奏仍待真人複驗 |

## 根因和改法

- 原版[工筆圖集](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/assets/chars/paint_faces.py)是 2048 × 1024、每格 512 × 512。角色共用 KTX2，12 級 mip，非等向性過濾為 4。眼球又只分到一格的四分之一。越肩鏡頭固定 31°，同樣一張臉離鏡頭越遠越小。高畫質在本次裝置像素比為 1 的瀏覽器實畫 1920 × 1080、4× 多重取樣。對話距離小於低畫質人物切換距離 4.34 公尺，拍攝時未切簡模。對焦點到臉的距離和深度緩衝的軸向深度略有差異，常見越肩構圖仍在前方 0.35 公尺、後方 1.1 公尺的清晰區內。原片裡掌櫃背後酒甕較虛，眉眼本身則受到取樣面積和正面暖光影響。
- [鏡頭](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/camera.ts)沿用避障後可用的站位，越肩時依距離改焦距，直式另取視角。跟隨鏡頭縮放與轉動不受這部分改動影響。[補光](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/director.ts)移向斜上方，降低暖色投光量，讓鼻樑與眼窩保留明暗。保留全景曝光、景深、泛光和抗鋸齒，沒有在截圖上補細節。
- [臉部](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/face.ts)以雙眼為比例尺調整眶骨、上瞼、頰凹、鼻尖、鼻翼、下唇、頦溝和耳廓，年幼者保留圓頰，老人留眼尾紋與下瞼袋。眉頭、唇弓、下唇反光與鼻翼依圖集 UV 描線，線寬按投影面積收淡。臉部圖集微調取樣偏移，保留 mip。近處虹膜和雙點眼神光跟隨眼球 UV，3.4 至 6 公尺過渡回圖集。陸聽雪留冷色眼睛。
- [手、衣、髮與表情](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/body.ts)使用同一份角色材質。沿指骨展開手指的局部座標，補指節摺痕與甲面，骨架與握把接觸位置不變。頭殼髮流和布面褶頂依靜止模型取樣。眨眼約 70 毫秒闔、20 毫秒停、120 毫秒開，向下看會跟著落瞼。說話時小幅動眉、唇角和下頜。[對話](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/game.ts)在語音開始後跟隨播放狀態，關閉配音或未載入時按字數估算，旁白不動口。未做逐音素對口。仍由玩家按鍵翻頁。
- 這些改動沿用原有 MakeHuman 基模和原創圖集，沒有新增下載的角色檔、材質通道或繪製批次。兩階網格和換裝共用相同的造型規則。

## 正式鏡頭與固定光位分開看

遊戲畫面由 Chromium 高畫質擷取，保留字幕和介面。可下載 WebP 以 100% 比例看原尺寸。新舊對照的程式版本是 [V2 原版](https://github.com/fallrising/game-dev-lab/tree/2cb324337fbb99a4849683b37e01053816cbf686/games/wangyun-village) 與本分支。同場景設定、相同台詞，鏡位由各版遊戲決定。固定光位組圖才是完全相同相機的對照。

| 人物 | 遊戲原圖 1920 × 1080 | 看哪裡 |
| --- | --- | --- |
| 主角沈雲歸 | [村口跟隨](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/hero.webp) | 原劇情首段無主角台詞，使用正常轉向和滾輪最近檔，臉只佔畫面一小部分 |
| 許掌櫃 | [V2](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/innkeeper-v2.webp) → [V3](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/innkeeper.webp) | 客棧隔櫃，檢查冠帽、鬍鬚、眼窩的明暗 |
| 挑水嫂 | [V2](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/water-v2.webp) → [V3](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/water.webp) | 井邊，檢查工作被打斷時眼神和轉身 |
| 顧長亭 | [V2](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/gu-v2.webp) → [V3](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/gu.webp) | 日光裡的眉峰、臉頰舊傷、灰髮和下巴鬚根，舊版正值眨眼 |
| 石榴 | [夜巷](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/shiliu.webp) | 夜色下較圓的臉型、眼睛和手勢 |
| 灶婆婆 | [石匠村](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/zaopo.webp) | 深眼窩、下瞼袋、耳鬢、顴骨與頸部銜接 |
| 陸聽雪 | [劍塚](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/lu.webp) | 白髮層次、淚痣、虹膜冷色與唇色 |

[八人同機位並排](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/compare.webp)每組左舊右新，依次為主角、挑水嫂、掌櫃、顧長亭、陸聽雪、石榴、灶婆婆與老農。[全員正面](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/front.webp)和[全員轉側](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/turn.webp)包括兩位敵人與兩套換裝。裝備欄工具保留 480 × 480 的原生取景，沒有拉伸重採樣。用[正面題](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/match-front.png)與[轉側題](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/match-turn.png)檢查能否單靠臉部辨識，從左到右、從上到下編號，主角換裝可重複配對。作答後再開[答案](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/face-v3/match-key.json)。

## 對話動作

[許掌櫃說話及眨眼](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/portrait-v3.mp4)取自高畫質正式遊戲對話鏡頭，畫布 960 × 540、每秒 12 格、連續 2.5 秒，保留整個畫面和字幕。這段短片專看表情，無聲。[重拍程式](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/face-film.mjs)在櫃前等到下一次自然眨眼前約 1.9 秒才搭話，避開最初的轉場，再依遊戲時間等距錄製 30 格。沒有手動設定表情、替換角色材質、補幀或後製修臉。

已在無顯示器環境完整播放，另取全片與眨眼前後的連續畫格檢視。第一格保留正在淡出的介面。約 1.08 秒閉眼，1.17 秒半開，1.25 秒睜開。下頜相對靜止角在 0 至 0.130 弧度之間。閉眼時上眼瞼還有折角，每秒 12 格只能看到幾格過渡，仍待真機檢視。

## 返修記錄

- 第一輪裝備欄還沒更新動畫就先繪製，三維函式庫的四維向量末項預設為 1。收唇位移原本以公尺為單位，第一格便把嘴唇推出臉外。改成初始四項顯式為零，在 24 套角色建構時加斷言。
- 第一輪遊戲近照裡許掌櫃低頭，頭高差超過 20 公分時優先選到側拍，主角另一側超出畫面。改為低頭站姿優先越肩取景。雙人鏡頭按距離調整視野，保留坐姿、台階和障礙物的選擇空間。以兩種櫃前距離、三種頭高重測。
- 第一輪用模擬時鐘快轉對話，截圖時實際的 CSS 時鐘還沒淡出地名和任務卡。複拍工具會等介面本身的透明度降到 1% 以下，沒有移除遊戲提示。
- 第一輪日光中顧長亭髻前露出圖集反光折角，調低頭皮亮度圖的權重，髮流改沿頭型補色。保留原有頂點與髮片密度，仍能從特寫看出多邊形輪廓。
- 轉側檢查又找到兩處小面積穿模。挑水嫂頭巾下有一塊三角形頭皮，比髮殼凸出約 0.3 毫米。灶婆婆白鬢下的皮膚最多凸出約 0.8 毫米。依眼骨中心、62 毫米瞳距歸一化量測，局部向內收額角與顳骨。直接用正式兩套模型，從正面和側面對六個穿出點投射光線，驗證第一層是髮殼且皮膚至少再退 0.4 毫米。
- 挑水嫂第一輪打斷時會以後腦面對玩家。挑行中允許她連同扁擔回身，操作井繩時改靠上身和視線轉向。灶婆婆有一句「她手裡的火鉗往前一遞」原本空手揮舞，已加入[火鉗及朝向主角右肘的動作](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/chores.ts)。旁白整句置於括號時，不再按字數驅動嘴唇。
- 裝備欄再巡發現下唇下方有一塊三角形折面。查下頜前側的交點，原本為了補接縫而前移的頸口伸出面部約 1.4 毫米。改為上移後向內搭，原處頸口退到面部後約 2.8 毫米。以挑水嫂和灶婆婆各九個點驗證下頜最外層確實是有臉部圖集的面部網格。
- 盲配工具重跑在同一目錄時，曾把自己上次輸出的 `match-front.png` 又當成一個人，畫面內出現縮小的拼圖。已排除該報表，實際連跑兩次，題數均為 22 張正面與 24 張轉側，答案檔逐位元組一致。

## 這次看得到的改變與限制

| 面向 | 本次觀察 |
| --- | --- |
| 辨識度 | 主角的斷眉、顧長亭的舊傷、陸聽雪的淚痣及石榴的雀斑可跨鏡位辨識。若只看黑髮長者的鼻口，仍容易混淆。本輪由參與製作的 AI 先看無字題組，24 張轉側與正面配對相符。已見過素材，這個結果不能代替獨立玩家試辨或美術評級 |
| 清晰度 | 以原圖估讀瞳孔中心，許掌櫃約 67 → 100 像素，挑水嫂約 68 → 98 像素。這是兩眼的投影間距，受頭部角度影響。另將 22 公分直尺投影到六個對話焦點，末輪分別約為許掌櫃 345、挑水嫂 345、顧長亭 346、石榴 344、灶婆婆 344、陸聽雪 345 像素。此數量測構圖，不是銳度或美術評分 |
| 精緻度 | 斜光下鼻翼、眼皮和眉尾較容易分開。掌櫃唇上鬚仍有片狀邊緣，顧長亭髮髻反光仍有折角，石榴下巴與脖子的分界在夜色反光處看得出來，指甲與髮絲仍屬簡化表現 |
| 表情自然度 | 正式眼瞼與下頜在連續 150 格骨架試演中有闔眼、睜眼與收聲，對話截圖可見嘴角與視線有變化。說話節奏有停頓，沒有逐字對嘴。字幕停留、眨眼節奏與眾人神態仍須真人看連續畫面確認 |

已執行 TypeScript 型別檢查與人物、鏡頭兩套共 30 個測試，均通過。近照使用 Chromium 軟體繪製，桌機和手機幀率仍待真機確認。火鉗遞出時越肩近照中的字幕遮到手，這一格只能看出向前傾身，火鉗接觸位置需另外從側面檢查。

## 重測

在[正式遊戲目錄](https://github.com/fallrising/game-dev-lab/tree/task/wangyun-art-audio-v3/games/wangyun-village)建置後，依序執行以下工具。測試使用 Playwright 和 Chromium。環境變數 `DIST` 可指向另一份建置，對照時各用一個全新的輸出目錄。

```sh
npm run build
npx vitest run tests/face.test.ts tests/camera.test.ts
node tools/faces.mjs shots/faces
node tools/face-match.mjs shots/faces
node tools/face-play.mjs shots/face-play
node tools/face-film.mjs shots/face-movie
```

[遊戲內複拍工具](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/face-play.mjs)設定時辰、任務條件、站位和待機亂數，經正式對話及跟隨鏡頭繪製，保留介面。對照版本由同一工具觸發同一段台詞，遠近和角度仍由各自的遊戲鏡頭決定。程序模擬、異步載入和新版工作路線會改變姿勢或位置。另有[裝備欄近照](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/faces.mjs)、[盲配工具](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/face-match.mjs)及[角色測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/face.test.ts)。

舊版以 V2 建置重現相同遊戲情境。指定 `DIST` 指向舊版靜態輸出，仍由本分支的工具控制。

```sh
DIST="$V2_DIST" node tools/faces.mjs shots/old
DIST="$V2_DIST" node tools/face-play.mjs shots/play-old innkeeper water gu
node tools/face-export.mjs shots/old shots/faces shots/play-old shots/face-play
```

[彙整工具](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/face-export.mjs)已驗證十張原尺寸遊戲截圖轉檔前後的 RGB 位元組完全一致。正面及轉側組圖由上面的裝備欄工具以 WebP 品質 94 匯出，八人並排圖為無損格式。盲配題僅用於辨認，依原測試裁切縮至 240 像素寬。
