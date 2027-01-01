# 〈井上弦〉與村裡的工作聲

[從東街到客棧再出門，83 秒原聲](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/walk-v3.mp4)。第 10 秒前後有井繩和水聲，24 秒澆花，43 秒進室，54 秒對話，78 秒回村。整段按遊戲時間解碼監聽，AAC 最高峰 −3.4 dBFS，平均 −30.7 dBFS，未測到連續半秒低於 −52 dB 的靜音。片中靠近掌櫃剛聽見招呼就進了正式對話，舊播放節點會立即停止。複聽後在[人聲處理](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/audio.ts)加上 65 毫秒招呼收音、18 毫秒翻頁收音和下一句的最早起音時間。[測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/audio.test.ts)分別驗證上一句還在下載、已經出聲和關閉語音三種情形。互動優先，提早翻頁仍可能略過句尾。

## 試聽

[各地與三結局，2 分 12 秒](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/airs-v3.mp3) 是每段 12 秒的抽樣合輯。總音量全開，每段首尾有短淡入淡出。依次為 0:00 晨霧、0:12 市集、0:24 客棧、0:36 鐵匠鋪、0:48 雨、1:00 夜、1:12 山道、1:24 劍塚、1:36 晴、1:48 守、2:00 同守。

| 聲軌 | 聽點 |
|---|---|
| [改前〈借燈〉](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/lantern-v2.mp3) ／ [改後〈井上弦〉](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/lantern-v3.mp3) | 同一條 32 秒事件軸。風先起，約 1.8 秒落第一指。8 秒入市集，12 秒到溪邊，16.5 秒彈劍，19.5 秒入劍塚，23 秒開戰，28.3 秒收劍聽回話。 |
| [普通交手與守劍人](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/duel-v3.mp3) | 28 秒，先聽山道交手。12 秒到劍塚，14 秒守劍人接戰。保留風聲，省去刀劍碰撞，方便聽兩段速度、低弦和斷奏。 |
| [村裡的工作聲](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/work-v3.mp3) | 26 秒，關琴、留環境。從 0.5 秒起每隔 1.2 秒左右交替。依次為拉繩、入水、滿桶、負重腳步、倒水、空桶、回程腳步、掃地、擦桌、打鐵、風箱、搗藥、洗衣、採茶、鋤土、落子、攪鍋、理貨、紙頁、鑿石與織機。 |

[改前版本](https://github.com/fallrising/game-dev-lab/tree/2cb324337fbb99a4849683b37e01053816cbf686/games/wangyun-village)與本版都從建置後的 GameAudio 取樣。上表是固定站位與事件時序的 OfflineAudioContext 試聽，音效長短與音樂轉場走正式遊戲邏輯。工作聲以固定順序單獨觸發，動作同步另看連續遊戲影片。試聽檔供審查，遊戲啟動不下載這些 MP3。

## 查到什麼，怎麼修

- 舊版的打鐵、鑿石、拉繩按種類共用倒數計時器。同一類的兩人會互相搶聲，已停手的鑿子還可能接連響。現在由[工作動作](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/actors.ts)的時鐘在[跨過接觸點時](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/workSounds.ts)送一次事件。以錘頭為例，沿握點外推 28.5 公分，取樣 100 個姿勢，最低點在原動作的 41%。搗藥取杵頭高度的谷底。讀書的紙聲跟動作周期走，沒有另算紙張接觸。
- [挑水嫂的扁擔](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/water.ts)在取繩、桶入水、放桶與傾水時各送事件。負重與空擔腳步取自步態落腳。對話對象、離場和沒有動作的格子都不排後續撞擊。首輪回聽時，拉繩和傾水都只有一下短響。返工後把摩擦、水流的持續時間與木桶的撞擊分開，加上繩股微小的脈衝和不同大小的氣泡。
- [配樂](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/score.ts)保留單琴、每句六撥與先環境後琴的節奏。低弦提起五度，第三音才滑上去。晨霧用較暗的低弦，日間較輕快，雨天高弦往下，夜橋拉開句距。原先除了祠堂，室內一律無琴。客棧現有短截音與爐火，鐵匠鋪低弦複撥留給風箱換氣。石匠村與山道各有句序，劍塚拔劍前只有山風。普通戰七句、頭目八句輪換。三個結局由[遊戲流程](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/game.ts)選曲，跨字幕機位仍接續同一句。晴往高處收，守退回低弦，同守兩次相隔八度的問句。
- [音源與混音](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/audio.ts)使用兩種撥點的弦樣本。強弱、擦弦、木面共鳴、滑音回落與止弦分開控制。琴樣本在空檔分幀預算，毋須新音源包。雨量進出用不同門檻。溪聲和工作聲隨鏡頭方位變化，工作聲遠處衰減並削高頻。室內加快風雨淡出，留下較低的雨聲。語音實際開口時將環境與琴壓到原本的 39%，招呼為 65%，結束或中斷後漸回。敵人起手到揮出先壓低背景，保留武器預警。

## 重測

[離線輸出工具](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/audio.mjs)可用 `npm run audio -- lantern work duel dawn village inn forge rain night trail arena broken guard oath --sec 12`。工作、交手和前後試聽各有固定長度。取樣率 44.1 kHz，雙聲道。風、鳥、撥點噪聲和力度都有變化，重跑數值會略有差異。

| WAV | 整體響度 LUFS | 取樣峰值 |
|---|---:|---:|
| 改前 32 秒 | −26.0 | 0.26 |
| 改後 32 秒 | −27.8 | 0.25 |
| 普通交手與守劍人 | −25.3 | 0.28 |
| 工作聲，關琴 | −38.9 | 0.16 |

在第二輪交手試聽的 12 秒轉場，舊曲已預排的下一撥會從淡出的音量中漏出起音。現改為每一撥都能獨立取消，淡出只留已經開始的音。重錄後 12 至 14 秒只聽見風聲。合輯來自第二輪逐景試聽，這些片段都沒有切換場景。現場以 Web Audio 合成，特別是木桶和短促落子的音色仍帶有合成感。

[回歸測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/audio.test.ts)新增時段、雨勢滯後、室內與結局切換，並在每秒 20、30、60 格驗打鐵、鑿石和搗藥的落點次數。另測同類接觸同時出聲、遠距消音、下一格不重播。[瀏覽器測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/audio-live.mjs)另查手勢解鎖、語音、試聽、靜音與切回恢復。網頁聲卡輸出與遊戲錄音可覆核混音，手機外放、耳機、藍牙延遲、來電中斷及硬體靜音鍵仍待實機。

## 實時訊號複驗

[第二次室外跟拍](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/cart-v3.mp4)保留遊戲音量。0 至 5 秒先有鐵砧，貨郎說話時撥弦退下。15 秒左右能分出井繩和入水，靠近花缸再聽到傾倒聲。工作試聽把場景以外的聲音關掉，實際遊戲裡的工作聲比配音小。

首次 [Chromium 即時音訊測量](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/audio-live.mjs)報開場沒有風。加入計時後確認第一筆資料已到第 17.42 秒，錯過原有的前 1.3 秒。只提早掛接仍偶有漏取，於是改為等標題首幀合成後再觸控，在同次 pointerdown 接上量表，另要求前 1.3 秒確有樣本。時間、振幅與靜音門檻均保留。再跑兩次，分別取得 25 和 28 個開場樣本，音樂皆為 0、混音峰值為 0.02885 和 0.02592。第 1.8 秒後獨奏峰值分別為 0.247 和 0.267。觸控、鍵盤恢復、設定試聽、重劈、語音和關閉分軌皆通過。實體裝置的聲音政策及響度仍待確認。
