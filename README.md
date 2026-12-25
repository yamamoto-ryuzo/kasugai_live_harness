# KASUGAI Live Harness

KASUGAI 思想に沿った AI 制御アプリ/API サイドカー群を一括開発するハーネスです。

`qgis_live_harness` が QGIS プラグイン群を一括管理するように、このリポジトリは KASUGAI 系の小規模アプリを `sidecars/<id>/` に集約します。実際の API サイドカーだけでなく、事実上単独の WebView2 アプリも、同一思想で開発されるアプリであればここに置きます。

## 現在の収録アプリ

| ID | 種別 | 既定ポート | 概要 |
|---|---|---:|---|
| `kasugai_rent` | API サイドカー | 8420 | Chrome を自動起動し、LIFULL HOME'S 等の賃貸サイト検索・物件抽出・スコアリングを行う |

## クイックスタート

```powershell
cd C:\devin\kasugai_live_harness
npm install
npm run start:rent
```

ブラウザで `http://127.0.0.1:8420/` を開きます。

## テスト

```powershell
npm test
npm run test:rent
python scripts/test_mcp.py  # 実サーバー起動中の MCP 疎通
```

## 設計方針

- 127.0.0.1 固定のローカルサービス
- REST + OpenAPI + MCP を標準装備
- ブラウザ自動化は Playwright/CDP 経由。CAPTCHA やログインは自動回避せず人間へ返す
- KASUGAI 本体は WebView/ハブに徹し、業務ロジックは各アプリ側へ閉じる
- 詳細は [AGENTS.md](AGENTS.md) を参照

## 免責事項

本システムは個人のPCで作成・テストされたものです。ご利用によるいかなる損害も責任を負いません。
