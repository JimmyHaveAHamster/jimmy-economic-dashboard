# jimmy-economic-dashboard

全球經濟與地緣政治指標儀表板（繁體中文、支援手機與桌面瀏覽），每日自動更新並發布於 GitHub Pages。

- **線上儀表板**：https://jimmyhaveahamster.github.io/jimmy-economic-dashboard/
- **涵蓋區域**：全球、美國、台灣、中國、歐洲，以及烏俄戰事、伊朗戰事與台海局勢。
- **更新排程**：每日 **台北時間 07:30（UTC 23:30）** 自動執行（含週末），亦可於 GitHub Actions 手動觸發（`workflow_dispatch`）。

## 九大指標分群

1. **股市**：S&P 500（主要）、區域股市起點=100 比較圖、QQQ、道瓊、台灣加權、台積電、滬深 300、恒生、歐洲 STOXX 600
2. **利率與貨幣政策**：美國聯邦基金利率、台灣央行重貼現率、歐洲央行存款機制利率、美債 2Y/10Y、10Y-2Y 利差、德國 10Y 與美德利差
3. **通膨**：美國核心 PCE（主要）、美國 CPI、歐元區 HICP、台灣 CPI、中國 CPI（同一張年增率走勢圖、2% 目標線、年增與月增率）
4. **就業**：美國非農就業新增（12 個月長條 + 3 個月均線）、失業率、每週初領失業金（含 4 週平均）
5. **經濟活動**：製造業 PMI（中國官方 PMI 含 50 榮枯線）、中國 70 城新屋價格年增率均值；其餘缺乏免費 API 之項目保留顯示並標明原因
6. **匯率**：美元指數 DXY（主要）、USD/TWD、USD/CNH、EUR/USD
7. **大宗商品**：布蘭特原油與黃金（雙全球主要指標）、WTI 與布蘭特價差、銅、歐洲天然氣 TTF、小麥
8. **市場風險**：VIX 恐慌指數（主要）、美國高收益債利差、義大利與德國 10 年公債利差
9. **地緣政治風險**：烏俄戰事、伊朗戰事、台海局勢（含近 3 個月每日共機艦活動走勢、事件時間軸、自動 RSS 國際新聞與連動市場指標）

## 每日地緣政治摘要更新格式（`data/geopolitics.json`）

地緣政治摘要獨立存放於 `data/geopolitics.json`，可供助理透過 Composio 每日更新（更新後推送至 `main` 即會自動同步至 `public/data/geopolitics.json` 並重新部署）。

### 時間軸顯示、標記與歸檔規則

- **前端顯示（預設 8 則）**：每個區域的時間軸在前端依 `date` **由新到舊排序**，預設顯示最新的 **8 則**事件；超過 8 則時，較舊事件收納於「顯示更多（尚有 N 則）」按鈕中，可隨時展開或再次收合（支援鍵盤操作與手機版面）。
- **重大事件標記（`major`）**：每則時間軸事件支援選填布林欄位 `"major": true`，前端會顯示「重大」小標籤。僅用於真正的局勢轉折點，例如：停火開始／結束／破裂、重大制裁方案、大型軍演、正式政策或法律變動，或改變局勢的重大攻擊；請審慎標記。
- **同事件後續更新規則（避免重複條目）**：若新聞為既有事件的直接後續發展（例如同一起軍事行動、同一項停火或法案的後續表態），應**直接更新既有條目**的 `date`、`detail` 與 `sourceName`／`sourceUrl`，而非新增一則重複條目。
- **30 天自動歸檔（`data/geopolitics-archive.json`）**：每日 GitHub Actions 執行 `scripts/fetch-data.mjs` 時，會自動呼叫 `scripts/archive-geopolitics.mjs`，將台北時間下**超過 30 天**（滿 30 天當日仍保留）且**非 `major`** 的事件，依區域搬移至 `data/geopolitics-archive.json`。歸檔採「附加並去重、絕不刪除既有紀錄」，且會先寫入歸檔檔後才更新主檔；若任一檔案 JSON 解析失敗，則兩檔皆維持不動，不影響其餘指標更新。

結構範例：
```json
{
  "schemaVersion": "1.0",
  "updatedAt": "2026-12-29T08:00:00+08:00",
  "updatedBy": "Grok Bot",
  "regions": {
    "russia_ukraine": {
      "title": "烏俄戰事",
      "statusLevel": "high",
      "statusLabel": "高度警戒",
      "summary": "簡短現況摘要...",
      "watchPoints": ["觀察重點 1", "觀察重點 2"],
      "timeline": [
        {
          "date": "2026-12-27",
          "major": true,
          "title": "事件標題",
          "detail": "事件簡述",
          "sourceName": "Reuters",
          "sourceUrl": "https://..."
        }
      ],
      "unavailableMetrics": []
    }
  }
}
```

## 主要資料來源（皆為免費免金鑰）

- **美股、台股、港歐股、大宗商品、匯率、VIX**：Yahoo Finance
- **滬深 300**：騰訊行情日線 API（`sh000300`，備援 Yahoo Finance）
- **美元兌離岸人民幣（USD/CNH）**：新浪財經離岸外匯日線（`fx_susdcnh`，備援 Yahoo Finance）
- **美國利率、公債殖利率與就業／通膨**：NY Fed 官方 API（聯邦基金目標區間）、美國財政部每日殖利率曲線 CSV（2Y / 10Y / 利差）、U.S. BLS 官方 API v1（CPI、非農就業、失業率）、FRED（核心 PCE、歐元區 HICP、初領失業金、高收益債利差，核心 PCE 另備援 BEA / DBnomics）
- **歐洲與台灣官方來源**：ECB Data Portal（歐洲央行利率、德義 10 年公債月度殖利率）、台灣央行（重貼現率）、證交所（外資買賣超）、中山大學台海監測系統（共機艦每日數據）
- **中國總經**：東方財富／中國國家統計局（官方製造業 PMI、70 城新屋價格年增率均值）
- **中國 CPI 年增率（china_cpi）**：東方財富（中國國家統計局官方資料，RPT_ECONOMY_CPI），年增率取 NATIONAL_SAME，月增率取 NATIONAL_SEQUENTIAL
- **台灣 CPI 年增率（taiwan_cpi）**：[行政院主計總處「消費者物價基本分類指數」](https://data.gov.tw/dataset/6019)官方 XML 開放資料；年增率取總指數官方公布值，月增率依總指數計算

## FRED 本機快取（`data/fred-cache.json`）

由於 `fred.stlouisfed.org` 會阻擋 GitHub Actions 雲端主機連線，下列 4 項依賴 FRED 的指標（共 5 條序列：`PCEPILFE`、`CP0000EZ19M086NEST`、`ICSA`、`IC4WSA`、`BAMLH0A0HYM2`）由助理本機的每日摘要排程先更新快取並提交至 `main`，再由 GitHub Actions 讀取：

- **更新指令**（零外部套件、免金鑰）：
  ```bash
  node scripts/fetch-fred-cache.mjs
  ```
- **運作機制**：
  - 助理電腦上的每日摘要排程會執行上述指令更新 `data/fred-cache.json` 並提交回本儲存庫。
  - 若單一序列抓取失敗或異常截斷，會保留該序列先前的快取資料與抓取時間，並以非零結束碼回報失敗序列名稱。
  - `scripts/fetch-data.mjs` 針對這 4 項指標會採用最新有效觀測日之來源（比較快取與直連來源）；若快取於 36 小時內剛抓取過則略過直連 FRED 以節省時間；僅在快取超過 72 小時且無任何直連來源成功時，才會標示為「資料待更新（stale）」。

## 資料容錯與本機執行

- **防回退保護**：所有指標若新抓回的最新觀測日期早於已儲存資料，系統將保留既有較新資料，不會以舊資料覆蓋。

- 若單一免費資料來源暫時失敗，`scripts/fetch-data.mjs` 會自動保留上一次成功的數據並標示為「資料待更新（stale）」。
- GitHub Actions 推送時具備自動 `fetch + rebase`（衝突時自動重跑並套用於最新 `main`）機制，避免覆蓋每日地緣政治摘要排程的並行提交。
- 零外部 npm 相依套件（需 Node.js 20+）：
  ```bash
  node scripts/fetch-data.mjs
  ```
