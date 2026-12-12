# 盤門｜台股 × 美股 AI 戰情解盤門（公開靜態版）

整合 **台股盤門（`./tw/`）** 與 **美股盤門（`./us/`）** 的零後端靜態公開版本，搭配 GitHub Actions 每天自動抓取最新盤後數據並更新網站，可免費部署於 **GitHub Pages**、**Cloudflare Pages** 或 **Vercel**。

## 專案結構
- `index.html`：雙市場總入口（自動載入最新台股／美股收盤與多空分數）
- `tw/`：台股盤門靜態戰情室
- `us/`：美股盤門靜態戰情室
- `data/tw/`、`data/us/`：每日盤後 JSON 資料庫
- `scripts/`：TWSE 與 Yahoo Finance 盤後抓取腳本
- `.github/workflows/`：雲端定時排程（美股 07:30、台股 18:30 台北時間自動更新）

## 3 分鐘免費上線（GitHub Pages）
1. 在 GitHub 建立一個新的公開儲存庫（例如 `market-warroom`）。
2. 在本目錄開啟 PowerShell，將程式碼推上 GitHub：
   ```powershell
   cd d:\Yongi-Antigravity\market-warroom-public
   git init
   git add .
   git commit -m "feat: initial Taiwan and US market war room"
   git branch -M main
   git remote add origin https://github.com/<你的帳號>/market-warroom.git
   git push -u origin main
   ```
3. 進入 GitHub 儲存庫的 **Settings → Pages**：
   - Source 選擇 **Deploy from a branch**
   - Branch 選擇 **main**、資料夾選 **/ (root)** → 按 **Save**
4. 約 1 分鐘後，即可透過 `https://<你的帳號>.github.io/market-warroom/` 全球公開瀏覽！
5. **（選配）開啟雲端自動更新**：進入儲存庫的 **Actions** 頁籤啟用 Workflows，每天美股 07:30 與台股 18:30 就會自動抓最新數據並推送更新，免開自己電腦。

## 本機預覽測試
```powershell
cd d:\Yongi-Antigravity\market-warroom-public
python -m http.server 8767
```
瀏覽器開啟 `http://127.0.0.1:8767` 即可檢視完整公開版。

## 免責聲明
本站僅彙整臺灣證券交易所（TWSE）與 Yahoo Finance 公開市場行情作為個人研究與數據整理參考，不構成任何投資建議。
