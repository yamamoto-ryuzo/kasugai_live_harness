# kasugai_rent

Chrome を自動起動し、賃貸サイトを検索して、希望条件に近い物件を抽出・整理する KASUGAI API サイドカーです。

## 状態

MVP 実装。現在は LIFULL HOME'S の賃貸物件リンク抽出に対応します。サイト構造変更に強くするため、固定 CSS セレクタだけでなく物件詳細リンク周辺テキストから正規化する方式です。

## 起動

```powershell
cd C:\devin\kasugai_live_harness
npm install
npm run start:rent
```

- UI: `http://127.0.0.1:8420/`
- Health: `http://127.0.0.1:8420/health`
- MCP: `http://127.0.0.1:8420/mcp`
- OpenAPI: `http://127.0.0.1:8420/openapi.yaml`

## 使い方

1. UI または MCP で Chrome を起動する
2. `searchUrl`、または地域/キーワードを入力する
3. 家賃上限、最低面積、徒歩上限、間取りなどを指定して検索ジョブを開始する
4. ジョブ状態をポーリングし、スコア順の物件一覧を受け取る

`searchUrl` は対象サイトで人間が条件指定した検索結果 URL をそのまま渡せます。現行 MVP ではこれが最も安定した経路です。

## MCP ツール

ツール名は `rent_<操作>` 規約（旧名・接頭辞なしでの呼び出しも受理します）。

- `rent_server_info`
- `rent_browser_status`
- `rent_start_browser`
- `rent_stop_browser`
- `rent_search_rentals`
- `rent_job_status`
- `rent_rest_request`

## 制約

- 対象サイトの利用規約、robots、アクセス頻度に従うこと
- CAPTCHA、ログイン、人間確認は自動回避しない。ジョブは `needs_user` になり、表示中ブラウザで人間が操作する。完了後は `POST /api/v1/jobs/{id}/retry` または MCP `rent_retry_job` で同じ条件を再実行できる
- 物件抽出はサイト構造に依存する。構造変更時はサイト別アダプタを改善する
- 現時点では問い合わせ・申込等の実世界副作用のある操作は実装しない

## 今後の拡張

- SUUMO、アットホーム等のサイト別アダプタ
- 検索フォーム操作のサイト別定型化
- 詳細ページの追加抽出
- 重複物件の横断統合
- 地図/通勤時間評価と KASUGAI Canvas 連携
- 新着監視・通知
