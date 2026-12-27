# jimmy-economic-dashboard

全球經濟與地緣政治指標儀表板（繁體中文、支援手機與桌面瀏覽），每日自動更新並發布於 GitHub Pages。

- **線上儀表板**：https://jimmyhaveahamster.github.io/jimmy-economic-dashboard/
- **涵蓋區域**：全球、美國、台灣、中國、歐洲，以及烏俄戰事、伊朗戰事與台海局勢。
- **更新排程**：每日 **台北時間 07:30（UTC 23:30）** 自動執行（含週末），亦可於 GitHub Actions 手動觸發（`workflow_dispatch`）。

## 九大指標分群

1. **股市**：S&P 500（主要）、區域股市起點=100 比較圖、QQQ、道瓊、台灣加權、台積電、滬深 300、恒生、歐洲 STOXX 600
2. **利率與貨幣政策**：美國聯邦基金利率、台灣央行重貼現率、歐洲央行存款機制利率、美債 2Y/10Y、10Y-2Y 利差、德國 10Y 與美德利差
3. **通膨**：美國核心 PCE（主要）、美國 CPI、歐元區 HICP（2% 目標線、年增與月增率）
4. **就業**：美國非農就業新增（12 個月長條 + 3 個月均線）、失業率、每週初領失業金（含 4 週平均）
5. **經濟活動**：製造業 PMI（中國官方 PMI 含 50 榮枯線）、中國 70 城新屋價格年增率均值；其餘缺乏免費 API 之項目保留顯示並標明原因
6. **匯率**：美元指數 DXY（主要）、USD/TWD、USD/CNH、EUR/USD
7. **大宗商品**：布蘭特原油與黃金（雙全球主要指標）、WTI 與布蘭特價差、銅、歐洲天然氣 TTF、小麥
8. **市場風險**：VIX 恐慌指數（主要）、美國高收益債利差、義大利與德國 10 年公債利差
9. **地緣政治風險**：烏俄戰事、伊朗戰事、台海局勢（含近 3 個月每日共機艦活動走勢、事件時間軸、自動 RSS 國際新聞與連動市場指標）

## 每日地緣政治摘要更新格式（`data/geopolitics.json`）

地緣政治摘要獨立存放於 `data/geopolitics.json`，可供助理透過 Composio 每日更新（更新後推送至 `main` 即會自動同步至 `public/data/geopolitics.json` 並重新部署）。

結構範例：
```json
{
  "schemaVersion": "1.0",
  "updatedAt": "2026-12-27T18:30:00+08:00",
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
          "date": "2026-12-25",
          "title": "事件標題",
          "detail": "事件簡述",
          "sourceName": "BBC News",
          "sourceUrl": "https://..."
        }
      ],
      "unavailableMetrics": []
    }
  }
}
```

## 資料容錯與本機執行

- 若單一免費資料來源暫時失敗，`scripts/fetch-data.mjs` 會自動保留上一次成功的數據並標示為「資料待更新（stale）」。
- 零外部 npm 相依套件（需 Node.js 20+）：
  ```bash
  node scripts/fetch-data.mjs
  ```
