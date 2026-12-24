# Hugo World v1.0 部署

1. GitHub 網頁庫 Settings → Pages → Deploy from a branch → main / (root) → Save。
2. Supabase 專案 Edge Functions → Secrets 新增 AUTHORIZED_USER_ID（設定為 Authentication → Users 的專屬帳號 UID）。既有 GITHUB_TOKEN 保持不變。
3. Edge Functions → Deploy a new function → Via Editor，名稱 world-reader；將 supabase/functions/world-reader/index.ts 完整貼進 index.ts 並部署。
4. 如新版 Publishable key 遇到 gateway JWT 驗證相容問題，可關閉 Edge Function 的 Verify JWT（legacy），本程式仍會以 Supabase Auth /user 獨立驗證每次請求及 UID。不要移除程式內驗證。
5. 確認公開註冊已關閉。使用 GitHub Pages 網址登入測試，重新整理按鈕會讀取最新私人庫。
6. 驗證：不帶 access token 呼叫後端須為 401 或 403；合法 UID 才可讀；私人文字及 GitHub token 不得出現在公開 repository、網頁源碼、快取或日誌。預設登入狀態只存在分頁記憶體；勾選「記住登入 24 小時」時，瀏覽器 localStorage 只保存刷新憑證、固定到期時間與識別碼，不保存密碼或 access token。

本程式不寫入私人庫，也不需要建立 Supabase 資料表。GitHub token 到期後，於 Supabase Secrets 更新即可。

## 登入期限
24 小時由首次登入起算，不因重新整理或換取新憑證延長。到期、登出或無效授權會清除本地登入狀態；登出盡力撤銷當前 Supabase session（local scope）。這是前端期限，不是 Supabase 伺服器強制最大 session 壽命。GitHub Pages 同 origin 的其他頁面可能讀取 localStorage，故僅建議在信任的私人裝置上勾選；若需強制伺服器期限或跨頁面隔離，需獨立 origin 及額外後端設定。
