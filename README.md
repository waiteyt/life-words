# 這是什麼？生活認知卡

給 3–6 歲孩子的生活認知遊戲。孩子跟大人生活在一起，對大人每天碰到的東西都有興趣，所以詞庫不限幼兒園教材：從香蕉、垃圾車，到軌跡球、簡報筆、行車紀錄器都有。

主要給 **iPad（Safari）** 用，直拿、橫拿都可以；手機和電腦也能玩。

## 玩法

- **看圖說說看**：出現一張圖，孩子說出名字。只要有出聲就算參與（不做語音辨識，避免挫折），接著播出正確唸法，由大人按「說出來了」或「還要練習」。旁邊的小圖可以點來放大。
- **聽聽看，點點看**：播出中文、台語或英文名稱，孩子點正確的圖。點到別張時，會告訴她那是什麼，把那張收起來，再問一次；剩下的越來越少，最後一定找得到。選項會隨答對的次數從 2 張增加到 4 張。長得很像的東西（`js/similar.js`）不會放在同一題。
- **我的貼紙簿**：答對過的東西會變成貼紙，照分類貼好，點一下可以再看、再聽。

兩種玩法都用間隔重複安排題目：答對的詞過幾天再出，答錯的近期再出。

## 在 iPad 上

1. 用 Safari 打開網頁，按「分享」→「加入主畫面」。從主畫面打開會是全螢幕，進度也不會被系統清掉。
2. 家長區「iPad 與離線」可以把圖片和台語錄音先存起來，沒有網路也能玩。
3. 主畫面版本和 Safari 的進度是分開的，換過去之前先用「進度與備份」備份。

## 詞庫與圖片

- 共 1,431 個詞，42 個分類。每個詞有中文、注音、英文，大部分有台語漢字與台羅，其中八百多個有教育部台語辭典的真人錄音。
- 目前 1,234 個詞有圖、可以出題。每一張圖都看過才放進 `data/cards.json`。**沒有合適圖片的詞不會出題**，家長區「詞庫 → 等你拍照的」會列出來，拍一張照片就會加入。
- 首頁可以選「常見的」或「全部」。

### 我們家的東西

家長區可以拍照新增家裡的東西，並錄下家人的中文、台語發音。**照片、錄音、進度都只存在這台裝置**，不會上傳到 GitHub 或任何伺服器。

## 家長區

首頁右上角的齒輪要**按住 1.5 秒**才會打開，避免孩子誤觸。可以設定出題語言、要顯示的文字、每題幾張圖、說話速度和語音；換圖、隱藏詞、改台語、錄音；下載離線資料；查看「會說」與「聽得懂」的詞數、備份和還原。

## 資料來源與授權

| 內容 | 來源 | 授權 |
|---|---|---|
| 注音 | 教育部《重編國語辭典修訂本》，經 [g0v/moedict-data](https://github.com/g0v/moedict-data) 整理；部分依台灣日常讀音校正（`data/zhuyin-overrides.tsv`） | 教育部 CC BY-ND 3.0 TW |
| 台語漢字、台羅、華語對照 | 教育部《臺灣台語常用詞辭典》，經 [ChhoeTaigi](https://github.com/ChhoeTaigi/ChhoeTaigiDatabase) 整理 | 教育部 CC BY-ND 3.0 TW |
| 台語錄音 `audio/tw/` | 教育部《臺灣台語常用詞辭典》詞目錄音，未經修改 | 教育部 CC BY-ND 3.0 TW |
| 兒童圖卡 `img/pic/` | 作者 Sergio Palao，來源 [ARASAAC](https://arasaac.org)，阿拉貢自治區政府（西班牙）所有；縮小並轉成 WebP | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)，**不可商業使用** |
| 照片 | 維基共享資源，使用時才載入，不放在 repo 裡 | 各圖授權見圖片來源頁（家長區點圖片可以找到） |
| 台灣日常用品圖 `img/own/` | 本專案自己畫的 | MIT |
| 中文、英文發音 | 裝置內建語音（Web Speech API） | — |
| 程式碼、詞表 | 本專案 | MIT |

如果以後想拿來做商業用途，要先把 `img/pic/` 的圖卡換掉。

## 架構

純靜態網站，不需要建置，可以直接放在 GitHub Pages。

```
index.html            入口
sw.js                 離線快取
css/app.css           樣式
js/app.js             首頁、兩種玩法、結束畫面
js/stickers.js        貼紙簿
js/parent.js          家長區
js/speech.js          發音、聽聲音、錄音（iPad 的聲音規矩都寫在這裡）
js/sfx.js             音效
js/images.js          圖卡載入
js/similar.js         長得像、不能同題的東西
js/offline.js         離線下載
js/store.js           本機儲存（localStorage + IndexedDB）
audio/tw/             台語錄音
img/pic/  img/own/    兒童圖卡、自己畫的圖
data/words.json       詞庫（建置後）
data/cards.json       每個詞用哪些圖，格式說明在 js/images.js 開頭
data/src/*.txt        詞表原稿（中文|英文|維基條目|emoji|級別）
data/*-overrides.tsv  注音、台語的人工校正
tools/                建置工具
封存/                 不再使用的舊檔案
```

### 改注音或台語

改 `data/zhuyin-overrides.tsv` 或 `data/taigi-overrides.tsv`，再執行 `python3 tools/apply_overrides.py`。

### 新增詞條

1. 編輯 `data/src/` 裡的文字檔，一行一個詞：`中文|English|維基條目|emoji|級別`。新詞加在最後面，前面的編號才不會變（孩子的進度是跟著編號記的）。
2. 下載資料並重新建置：

```bash
git clone --depth 1 https://github.com/g0v/moedict-data.git /tmp/moedict-data
xz -dk /tmp/moedict-data/dict-revised.json.xz
git clone --depth 1 https://github.com/ChhoeTaigi/ChhoeTaigiDatabase.git /tmp/chhoetaigi
cd tools && npm install && cd ..
python3 tools/build_words.py \
  --moedict /tmp/moedict-data/dict-revised.json \
  --taigi /tmp/chhoetaigi/ChhoeTaigiDatabase/ChhoeTaigi_KauiokpooTaigiSutian.csv
```

3. 在 `data/cards.json` 幫新詞加上圖。
4. 新的台語詞想要有錄音：到 https://sutian.moe.edu.tw/ 開發者主控台執行 `tools/fetch_sutian_ids.js`，把 `sutian-ids.json` 放進 `data/`，再執行一次步驟 2，並把對應的 mp3 放進 `audio/tw/`。

## 下一步：第三期

第三期目標是擴充到上萬個詞。詞可以批次產生，但圖片一定要有人看過，所以建議一次加一個主題（幾十個詞），不要一次灌進去。
