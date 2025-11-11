# proxy-beta — Croxy-like simple proxy (demo)

このリポジトリは、教育・実験目的の簡易的なプロキシ（Croxy 風）です。

注意: セキュリティとプライバシーに関する対策は最小限です。本番での使用は推奨しません。

使い方

1. 依存をインストール:

```bash
npm install
```

2. サーバーを起動:

```bash
npm start
```

3. ブラウザで http://localhost:3000 を開き、URL を入力してアクセスします。

実装の概要

- `server.js` — Express ベースの簡易プロキシ。`/proxy?url=` に指定した URL をサーバー側で取得し、HTML のリンクを書き換えて再配信します。
- `public/index.html` — URL 入力用の簡単な UI。

制限事項と注意点

- 完全な CSP/プライベートネットワーク防御はありません。
- JavaScript の複雑な動作（POST フォーム、WebSocket、CORS、認証クッキーなど）は網羅していません。
- 教育目的でのみ使用してください。

次の改善案

- ホスト名 -> IP の解決とプライベートアドレスブロックのブロック
- POST/フォーム送信のプロキシ、Cookie の安全な中継
- キャッシュ、タイムアウトの強化、より良い HTML/CSS/JS の再埋め込み
# proxy-beta