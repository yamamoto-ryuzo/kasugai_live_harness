# AGENTS.md — KASUGAI Live Harness

このリポジトリは、KASUGAI 思想に沿った AI 制御アプリ群を一括開発するハーネスです。`qgis_live_harness` が QGIS プラグイン群を `qgis-plugin/<id>/` に集約するのと同じ発想で、KASUGAI 系の小規模アプリ/API サイドカーを `sidecars/<id>/` に集約します。

## 基本思想

- **アプリは単体で動く**: 各フォルダは独立した API サイドカーまたは WebView2 アプリとして起動・検証できる
- **同一思想で作る**: 127.0.0.1 固定、REST/OpenAPI、MCP、AI 制御、ブラウザ標準技術、人間確認を残す自動化
- **実装形態は問わない**: 実際の API サイドカーだけでなく、事実上単独の WebView2 アプリもこのハーネスに置いてよい
- **KASUGAI 本体はハブ**: KASUGAI 本体には業務ロジックを入れず、URL/ポート/起動方法だけを登録する
- **正本はこのリポジトリ**: 収録アプリのソース、検証、ドキュメント、バージョンをここで一元管理する

## ディレクトリ規約

```text
sidecars/<id>/       個別アプリ/サイドカー。フォルダ名=アプリID
scripts/             横断スクリプト
docs/                ハーネス全体のドキュメント
sidecars/registry.json  アプリID・種別・既定ポート・起動コマンドの登録簿
```

`sidecars/<id>/` は原則として以下を持ちます。

- `README.md` — 目的、起動方法、API、制約
- `openapi.yaml` — REST/MCP 仕様（ネットワークサーバーを持つ場合）
- `package.json` または言語別マニフェスト — バージョンの正本
- `src/` — 実装
- `web/` — サイドカー配信 UI（持つ場合）
- `test/` — 単体/疎通テスト

## アプリ種別

| 種別 | 意味 | 例 |
|---|---|---|
| `api-sidecar` | HTTP/REST/MCP/UI を提供する常駐ローカルサービス | `kasugai_rent` |
| `webview2-app` | 単独の WebView2 アプリ。内部にローカルサーバーやブラウザ制御を持ってよい | 今後追加 |
| `tool` | 常駐しない CLI/変換ツール | 今後追加 |

## API サイドカー共通規約

- `127.0.0.1` のみにバインドし、`0.0.0.0` 禁止
- 既定ポートは `sidecars/registry.json` と `C:\devin\kasugai\KASUGAI_INTEGRATION_POLICY.md` のサイドカー登録簿へ追加する
- `GET /health`、UI、`openapi.yaml`、`POST /mcp` を提供する
- 長時間処理は `202 Accepted` + ジョブ ID で返し、`GET /api/v1/jobs/{id}` で参照する
- MCP は `initialize` / `ping` / `tools/list` / `tools/call` を最低限実装する
- 外部サイト自動化は利用規約・robots・アクセス頻度を尊重し、CAPTCHA/ログインは回避せず人間へ返す

## 収録アプリ

| ID | 種別 | 既定ポート | 役割 |
|---|---|---:|---|
| `kasugai_rent` | `api-sidecar` | 8420 | Chrome を自動起動して賃貸サイトを検索し、物件を抽出・正規化・スコアリングする |

## 検証

```powershell
npm install
npm test
npm run start:rent
```

- 単体テスト: `npm run test:rent`
- 実サーバー疎通: `curl http://127.0.0.1:8420/health`
- MCP 疎通: `python scripts/test_mcp.py`（実サーバー起動中に実行）
- ブラウザ実動作確認: UI または MCP から `start_browser` を実行し、制御用 Chrome が起動することを確認する

## 変更時のルール

- 個別アプリ固有の変更は `sidecars/<id>/CHANGELOG.md` に書く（作成されていれば）
- ハーネス構造・横断規約の変更はルート `CHANGELOG.md` に書く
- 新しいアプリを追加したら `sidecars/registry.json`・このファイル・ルート README・KASUGAI 統合方針のポート登録簿を更新する
- 外部サイト対応を増やす場合は、サイト別アダプタを分離し、利用規約確認と人間確認フローを先に実装する
