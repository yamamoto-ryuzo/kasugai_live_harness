# KASUGAI Live Harness ドキュメント

## 目的

KASUGAI 思想に沿うアプリ群を、実装形態の違いにかかわらず一括管理します。

- API サイドカー
- 単独 WebView2 アプリ
- 常駐しない補助ツール

共通するのは「ローカルで安全に動く」「AI から制御できる」「標準 API を使う」「KASUGAI 本体はハブに徹する」という思想です。

## kasugai_rent

`sidecars/kasugai_rent` は Chrome を自動起動して賃貸情報を検索・抽出・スコアリングする最初の収録アプリです。

詳細は [../sidecars/kasugai_rent/README.md](../sidecars/kasugai_rent/README.md) を参照してください。
