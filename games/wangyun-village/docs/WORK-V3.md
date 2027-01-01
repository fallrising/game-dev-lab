# 村裡的手藝

[61 秒工作動作錄影](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/chores-v3.mp4) ｜ [井邊側後方玩家視角](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/cart-v3.mp4) ｜ [玩家跟拍與現場聲音](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/walk-v3.mp4) ｜ [單獨聽各種工作聲](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/work-v3.mp3)

[工作站拍攝工具](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/work-v3.mjs)加 `--film`，使用遊戲內檢查鏡頭，取下主角和介面，以時辰對齊工作相位。無聲，640 × 360，每秒 6 格。前 25 秒連續跟著一趟工作，後 36 秒每兩秒換一站，依序為掃地、鍛打、爐旁風箱、看攤、落子、翻曬、採茶、洗衣、讀書、鋤地、擦桌、搗藥、煮食、織布、鑿石、掃路、拉繩及室內風箱。過程直接記錄 WebGL 畫布，沒有插補動畫。第 51 至 53 秒織機前柱部分擋手，另對照下表近照。取樣用於看工具和姿勢，部分站點只有一個揮動週期。

## 第一輪，從井沿跟到花缸

[舊版作息](https://github.com/fallrising/game-dev-lab/blob/2cb324337fbb99a4849683b37e01053816cbf686/games/wangyun-village/data/npcs.yaml)只寫「工作」。在井邊，舊版會演拉繩動作，繩索和桶卻是場景陳設，和雙手沒有關係。新作息把一趟拆成汲水、起擔、去程、放下、澆水和回程。兩個桶從頭到尾各用同一個模型，空桶可以看見桶底，滿桶有水面。扁擔中段有兩處布墊，末端有止滑繩圈與掛鉤。下工後，擔子停回井沿兩隻木叉。

[玩家視角的井邊對話](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/FACES-V3.md)可對照兩次遊玩。第一輪從背後開口只看見後腦，第二輪可見她帶擔轉向玩家。

第一天早上五點到七點、雨歇到下午一點、下午四點到傍晚六點半可以在井前等她。走到井邊才開始第一趟。每趟 25 秒，剩餘時間不夠走完一趟便先歇下。早上七點後到橋邊可以看到她洗衣。從[時間表](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/sim/schedule.ts)推回工作進度，沿用原本存檔的世界時鐘。讀檔後能復原對應時間的工作階段，沒有另存兩次記時之間的細小動作。

| 秒數 | 關節、道具與聲音 | 巡檢畫面 |
|---|---|---|
| 0–5 | 右手摘繩、上提、放入井中，提滿後掛回。水聲在入水時響，木桶聲在掛回時響 | [井邊](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/0.webp)、[提梁](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/1.webp)、[入水](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/2.webp)、[提桶](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/3.webp) |
| 5–10 | 換左手重做一次。另一桶的水面保留 | [動作時序](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/water.ts) |
| 10–15 | 雙手扶住扁擔，起身，退一步再轉身，肩膀定擔高。桶繩隨起停和落腳擺動 | [起擔](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/4.webp)、[去程](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/5.webp) |
| 15–18.6 | 先落地，再抬高澆兩盆花。水位降低，傾水聲隨水流結束 | [放桶](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/6.webp)、[澆花](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/7.webp) |
| 18.6–25 | 空桶回井，肩背較挺，空擔腳步較輕，卸回木叉 | [返程](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/8.webp) |

[正式模型](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/held.ts) · [動作與步態](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/actors.ts) · [雙手與工作點](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/chores.ts) · [對話與遮擋](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/director.ts) · [動作發聲時機](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/workSounds.ts) · [工作聲試聽](https://github.com/fallrising/game-dev-lab/raw/refs/heads/task/wangyun-art-audio-v3/games/wangyun-village/docs/media/work-v3.mp3)

## 第二輪，逐人檢視工作對象

依[正式作息](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/data/npcs.yaml)逐人檢查 19 人，含避雨、內外切換及劇情覆寫。下表「骨架」指載入正式 GLB 連續取樣，「畫面」指在正式繪製路徑關閉姓名與 HUD 後實際查閱的固定機位。只有劇情的居民另列，保留原事件條件。表中沒有畫面連結的項目，未取得可辨認該動作的獨立近照。

| 角色 | 工作對象、工具與接觸 | 反應或聲音 | 驗證與待查 |
|---|---|---|---|
| 挑水嫂 | 雙桶、竹擔、提繩、井、花缸。洗衣時雙手搓動布料 | 繩索、入水、滿桶落地、負重及空擔腳步、傾水、搓洗、水花 | 上表、骨架和[橋邊跪姿](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/16.webp)，此角度未涵蓋完整的木盆 |
| 許掌櫃 | 早晨雙手扶竹掃帚，開店後在櫃上推抹布 | 掃地聲、乾天揚塵、布擦木面 | 骨架、[掃地](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/9.webp)及[櫃檯畫面](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/19.webp) |
| 唐七 | 雙手捧起碗盞，身前是貨架和疊放的竹籃 | 瓷器輕碰 | 骨架及[攤前畫面](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/12.webp) |
| 福伯 | 店外掃地，店內托起器皿 | 掃地、揚塵與瓷器聲 | 骨架及[掃地](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/25.webp)，與掌櫃共用掃法 |
| 沈大夫 | 在診案後讀冊，出診時收起書本，到床邊與人說話 | 紙頁聲，出診停聲 | 骨架及跨區作息 |
| 阿蘅 | 在曬架旁手持竹籃揀藥，在醫館扶臼、舉杵下搗 | 枝葉和石臼聲 | 骨架、[藥架](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/14.webp)、[搗藥](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/20.webp) |
| 阿錘 | 沿用握錘手勢，錘頭由手腕帶動，面向砧座 | 落錘聲及火星 | 骨架及[鍛打畫面](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/10.webp) |
| 老鐵 | 爐邊雙手推拉木風箱，活塞滑入箱體 | 送風聲及火星 | 骨架、[室內風箱](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/28.webp)及[室外風箱](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/11.webp) |
| 王大娘 | 舀勺伸進右邊無蓋鍋，織機木凳上左右送梭 | 攪鍋、熱氣、織機聲 | 骨架、[織機座位](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/22.webp)及[鍋灶](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/21.webp)，巡場後再加長勺柄 |
| 柳遲 | 門外站讀，石凳及客棧書桌坐讀 | 翻頁聲 | [坐讀](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/17.webp)、站讀分別跑骨架 |
| 棋翁 | 坐在石凳執黑子，棋子跟著手指探向棋盤 | 落子聲 | 骨架及[棋桌](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/13.webp)，重查伸手時棋子是否離指 |
| 小豆子 | 跑過村門、橋和茶壟，雨中回屋簷 | 沿用原本的情境喊話 | 作息。沒有固定工位或職業工具 |
| 老農 | 上午提竹籃採茶，午休後雙手握鋤翻土 | 揀葉、鋤地及揚塵 | 骨架、[茶田](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/15.webp)、[鋤土](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/18.webp)，巡場後調整站位 |
| 顧長亭 | 客棧坐、碼頭等人，夜橋執劍，後段依任務換區 | 交談及原戰鬥聲 | 作息與任務覆寫。沒有新增工作 |
| 石榴 | 屋後蹲姿，依故事條件出現 | 原對話 | 作息。沒有新增工具 |
| 石敢 | 守營持刀，屈服後跪下，回村後換石錘 | 石擊聲及石屑 | 切換武器及握錘骨架，保留支線條件 |
| 陸聽雪 | 劍塚持劍，戰後坐下 | 原對話、首領戰 | 任務覆寫。沒有新增工作 |
| 灶婆婆 | 大灶攪鍋、拉繩、掃院，初見時持火鉗封肘 | 釜中水聲、蒸氣、繩索、掃地聲 | 骨架。火鉗對準主角右肘，實際站距仍會影響手掌可及範圍 |
| 老石頭 | 坐在工棚內扶石，右手握長鑿落在石面 | 鑿石和石屑 | 原有握距測試及[刻石畫面](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/24.webp) |

## 返修與複驗

- [井沿](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/src/render/props.ts)高 0.86 公尺。首輪提桶同時向前，會切過井沿。改成先側移上提再向井心送，兩次提桶越過井沿時的桶底最低 0.947 公尺。停在井邊時從井內往外看，石圈會擋住桶身，後續加厚雙叉並補木橫檔、包繩與鞍座。
- 掌心原本按手腕對齊，負重時中指第二節會離擔軸近 6 公分。改由握孔反推手腕，再沿擔子曲面收指。以每秒 30 格跑完一趟，負重直行段雙手取樣 126 次，最大約 3.05 公分，低腳位水平滑速中位數約 3.5 公分／秒。數值只涵蓋這段直行。
- 單獨的挑水分支曾跳過人物遮擋處理。現在沿用其他村民的前後與側向投影，鏡頭正被人擋住時才逐漸透過身體看主角。扁擔仍留在場景。路上對話可以帶擔轉身，汲水時保留井邊支點並回頭。結束對話後平順回正。
- [王家](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/data/zones/wang.yaml)原本工作點對準兩口鍋之間，織機前也沒有坐下。移到開口鍋前，延長勺柄，改坐織機本身的凳子。石棋桌太遠使棋子脫手，將石凳向內移 16 公分，改為讓棋子跟著指節移動。茶壟巡查發現腳踩在坡折上，將[老農的兩個工作點](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/data/zones/village.yaml)移到梯田平面。
- [窗下拉繩](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/docs/img/work-v3/27.webp)的近照顯示兩段繩脫開。[窗邊台基](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/data/zones/mason.yaml)比灶婆婆腳下高 0.323 公尺，原本沒扣掉。下移窗繩末端 0.32 公尺後，碰點落在紅繩結內，已加高度與平面位置回歸。
- 改雙手掃帚後，舊鑿石姿勢失去原本的回正量，最外一節指骨曾超過握柄檢查範圍。恢復刻石前傾量後，原[步態與握柄測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/gait.test.ts)連跑三輪均通過，標準不變。

## 取樣範圍

[回歸測試](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tests/water.test.ts)包含整趟路線、井圈淨空、兩次入水、空滿桶、落腳、對話暫停與恢復、雨天、就寢時段、工具顯示及離開工位。另以[巡檢工具](https://github.com/fallrising/game-dev-lab/blob/task/wangyun-art-audio-v3/games/wangyun-village/tools/work-v3.mjs)直接擷取建置後的 WebGL 畫面，640×360，中等畫質，保留原始尺寸。截圖取自兩輪巡場，部分在返修前拍攝。手部採二段骨 IK，桶的擺動用阻尼和步態近似，水面與水流用幾何物件表現。這些測試不保證每個指尖和衣袖在任意角度、所有動作轉換格均無穿插。除挑水以外，部分村民進入對話時會暫時收起工具，結束後回到工作。工作中的細小道具未加入玩家路徑碰撞，玩家貼近移動中的桶仍可能重疊。手機效能與觸控下的近距離視角仍待真機查驗。
