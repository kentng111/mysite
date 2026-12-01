# snu ポートフォリオサイト（snu-o.com）

設計事務所 snu の作品紹介サイト。Hugo 製の静的サイトで、GitHub Actions → GitHub Pages で公開している。
編集者（非エンジニア）は Obsidian で `content/` を編集し、フォルダ直下の bat ファイルで取得・公開する。

運用の詳細は `admin/手順書/`（特に `06_管理者向け.md`）が正。この CLAUDE.md と食い違ったら手順書を優先し、こちらを直す。

今後の改善項目は `admin/手順書/07_改善ロードマップ.md` にまとめてある（番号 A1・S1 などで指定。済んだらチェックを付ける）。

## 構成

| 項目 | 内容 |
|---|---|
| 生成 | Hugo **extended 0.151.0**（ローカルと `deploy.yml` で必ず同じ版。`latest` 禁止） |
| テーマ | `themes/hugo-book/`（submodule ではなく同梱。直接編集せず `layouts/`・`assets/` で上書きする） |
| リポジトリ | GitHub `kentng111/mysite`（private, `main` のみ） |
| 公開 | `main` に push → `.github/workflows/deploy.yml` → GitHub Pages（2〜3分） |
| ドメイン | `snu-o.com`（ロリポップで DNS 管理） |
| 言語 | 日本語 `index.md`（`/<slug>/`）・英語 `index.en.md`（`/en/<slug>/`） |

## フォルダ

- `content/<ページ>/index.md` … 1作品＝1フォルダ（page bundle）。画像も同じフォルダ。表紙は `cover_*.jpeg`。
  front matter: `index`(p001…), `title`, `slug`(URL固定), `tags`, `draft`, `color`, `year`
- `admin/` … Obsidian 用テンプレート（Templater）・管理表・手順書。サイトには出ない。
- `layouts/` … テーマ上書き。一覧の3ビュー/絞り込み=`_default/list.html`、言語切替=`_partials/docs/header.html`、リンク変換=`_markup/render-link.html`、画像サイズ指定 `![説明|300]`=`_markup/render-image.html`
- `assets/_custom.scss` … 見た目の調整はここ
- `static/` … ロゴ（`img/snu_logo.svg`）・favicon・JS（mixitup, oneko, `page-windows.js`＝一覧からページをウィンドウで開く）
- `scripts/` … `get-latest.bat`→`update.ps1`、`git-push.bat`→`publish.ps1`
- `_archive/` … 使わなくなった素材の保管（サイトに出ない）
- `.obsidian/` … 共有設定。`OA-file-hider` で技術系フォルダと CLAUDE.md を編集者から隠している
- 自動生成（git 管理外）: `public/`, `resources/_gen/`, `.hugo_build.lock`

## よく使うコマンド

```bash
hugo server --disableFastRender --buildDrafts --poll 700ms   # プレビュー http://localhost:1313/ （= preview_local.bat）
hugo --minify                                                # 本番ビルドの確認（public/ に出力）
```

## 作業ルール

- **`publish.ps1` は `git add -A` で全部コミットする。** 一時ファイル・個人ファイルが混ざらないよう `.gitignore` を保つこと。
- 複数PC・複数人で編集している。作業前に `git pull --rebase`、push 前にも pull。
- コミット・push はユーザーに確認してから。メッセージは既存に合わせ `更新 YYYY-MM-DD HH:mm : メモ` 形式でよい。
- `draft: true` のページは公開されない（プレビューでは `--buildDrafts` で表示される）。
- ページの URL は `slug` で固定。フォルダ名を変えても URL は変わらない。既存 `slug` は変えない（リンク切れになる）。
- 画像は元サイズのまま `content/` に置いてよい（`render-image.html` が WebP・複数サイズを生成。元画像は公開しない＝`hugo.toml` の cascade）。テンプレートで元画像の `.RelPermalink`/`.Permalink` を呼ぶと元画像が公開されるので注意。
- 編集者向けの操作（bat・Obsidian テンプレート）を変えたら `admin/手順書/` も更新する。
- Windows 環境。`core.autocrlf=true` のため LF→CRLF の警告は無視してよい。
- `gh` CLI は管理者PCで認証済み（`-R kentng111/mysite` を付けて使う。Actions の結果確認は `gh run list` / `gh run view --log`）。
