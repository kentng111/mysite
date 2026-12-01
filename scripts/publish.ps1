# =========================================================
#  snu サイト公開スクリプト
#  git-push.bat から呼ばれます。直接編集する必要はありません。
# =========================================================
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Stop-WithMessage($msg) {
    Write-Host ''
    Write-Host $msg -ForegroundColor Red
    Write-Host ''
    Read-Host 'Enterキーで閉じます'
    exit 1
}

Write-Host '=============================================' -ForegroundColor Cyan
Write-Host '  snu サイトを公開します' -ForegroundColor Cyan
Write-Host '=============================================' -ForegroundColor Cyan

# --- Git があるか ---
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Stop-WithMessage 'Git が見つかりません。管理者に連絡してください。'
}

# --- 初回のみ：記録に使う名前とメールを登録 ---
if (-not (git config user.name)) {
    Write-Host ''
    Write-Host '初回のみ、更新履歴に記録する名前とメールアドレスを登録します。' -ForegroundColor Cyan
    $n = Read-Host '名前（例: Kento Nagao）'
    $e = Read-Host 'GitHub に登録したメールアドレス'
    if (-not $n -or -not $e) { Stop-WithMessage '名前とメールアドレスが空のため中止しました。' }
    git config --global user.name $n
    git config --global user.email $e
}

# --- 変更があるか ---
$changes = git -c core.quotepath=false status --porcelain
if (-not $changes) {
    Write-Host ''
    Write-Host '公開する変更はありません。' -ForegroundColor Yellow
    Read-Host 'Enterキーで閉じます'
    exit 0
}

# --- 変更ファイルの一覧 ---
Write-Host ''
Write-Host '■ 今回公開される変更:' -ForegroundColor White
$draftWarnings = @()
foreach ($line in $changes) {
    $code = $line.Substring(0, 2).Trim()
    $path = $line.Substring(3).Trim('"')
    switch -Regex ($code) {
        'D'      { $label = '削除' }
        '\?\?|A' { $label = '新規' }
        default  { $label = '変更' }
    }
    Write-Host ("   [{0}] {1}" -f $label, $path)
    if ($label -ne '削除' -and $path -match '\.md$' -and (Test-Path -LiteralPath $path)) {
        $text = Get-Content -LiteralPath $path -Raw -Encoding UTF8
        if ($text -match '(?m)^draft:\s*true') { $draftWarnings += $path }
    }
}

if ($draftWarnings.Count -gt 0) {
    Write-Host ''
    Write-Host '■ 注意: 次のページは draft: true のため、サイトには表示されません' -ForegroundColor Yellow
    foreach ($d in $draftWarnings) { Write-Host "   $d" -ForegroundColor Yellow }
    Write-Host '   （表示したい場合は Obsidian で draft を false にしてください）' -ForegroundColor Yellow
}

# =========================================================
#  公開前のチェック
#  $problems: 公開を止める問題 / $notices: 確認のうえ公開してよい注意
# =========================================================
Write-Host ''
Write-Host '公開前のチェックをしています...'
$problems = @()
$notices = @()
$files = (git -c core.quotepath=false ls-files -z -c -o --exclude-standard -- content) -split "`0" |
    Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Sort-Object -Unique

# --- 1) content/ に画像・文章以外のファイルがないか ---
#     （ページのフォルダに置いたファイルは、画像以外でも誰でもダウンロードできてしまう）
$others = $files | Where-Object { $_ -notmatch '\.(md|jpe?g|png|gif|webp|svg)$' }
if ($others) {
    $p = @('■ 画像と文章（.md）以外のファイルがあります。公開すると誰でもダウンロードできてしまうため、公開できません。')
    $p += $others | ForEach-Object { "   $_" }
    $p += '   → 不要なら削除、残したいものはページのフォルダの外（_archive など）へ移してください。'
    $problems += , $p
}

# --- 2) 本文の画像が見つかるか（名前の大文字・小文字まで一致しているか） ---
$imgRe = '!\[[^\]]*\]\(\s*<?([^)\s>]+)'
$pub = @(); $drf = @()
foreach ($md in ($files | Where-Object { $_ -match '\.md$' })) {
    $text = [System.IO.File]::ReadAllText((Join-Path $root $md), [System.Text.Encoding]::UTF8)
    $isDraft = $text -match '(?m)^draft:\s*true'
    $dir = Split-Path -Parent (Join-Path $root $md)
    $refs = @([regex]::Matches($text, $imgRe) | ForEach-Object { $_.Groups[1].Value })
    $m = [regex]::Match($text, '(?m)^thumbnail:\s*["'']?([^"''\r\n]+?)["'']?\s*$')
    if ($m.Success) { $refs += $m.Groups[1].Value }
    foreach ($r in $refs) {
        if ($r -match '^(https?:|/|#|data:)') { continue }
        $rel = [Uri]::UnescapeDataString(($r -split '[?#]')[0]) -replace '^\./', ''
        $target = Join-Path $dir $rel
        $name = Split-Path -Leaf $target
        $parent = Split-Path -Parent $target
        $actual = $null
        if (Test-Path -LiteralPath $parent -PathType Container) {
            $actual = Get-ChildItem -LiteralPath $parent -File | Where-Object { $_.Name -eq $name } | Select-Object -First 1
        }
        if (-not $actual) { $msg = "   {0} : 「{1}」が見つかりません" -f $md, $rel }
        elseif ($actual.Name -cne $name) { $msg = "   {0} : 「{1}」→ 実際の名前は「{2}」（大文字・小文字が違う）" -f $md, $rel, $actual.Name }
        else { continue }
        if ($isDraft) { $drf += $msg } else { $pub += $msg }
    }
}
if ($pub) {
    $problems += , (@('■ 公開中のページで、表示されない画像があります。公開できません。') + $pub +
        '   → 画像の名前と本文の記述を完全に一致させてください（Alt + I で入れ直すと確実です）。')
}
if ($drf) {
    $notices += , (@('■ 下書きのページで、表示されない画像があります（公開はできます）。') + $drf)
}

# --- 3) content/ 以外の変更（サイトの仕組みのファイル） ---
$outside = $changes | ForEach-Object { $_.Substring(3).Trim('"') } | Where-Object { $_ -notmatch '^content/' }
if ($outside) {
    $notices += , (@('■ ページ以外（サイトの仕組み・設定）のファイルが変更されています。') +
        ($outside | ForEach-Object { "   $_" }) +
        '   → 自分で変えた覚えがなければ、ここで n を押して管理者に連絡してください。')
}

# --- 4) サイトを組み立てられるか（Hugo でビルドしてみる） ---
$hugo = Join-Path $root 'hugo.exe'
if (-not (Test-Path -LiteralPath $hugo)) {
    $cmd = Get-Command hugo -ErrorAction SilentlyContinue
    $hugo = if ($cmd) { $cmd.Source } else { $null }
}
if ($hugo) {
    $buildOut = & $hugo --logLevel error --renderToMemory 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) {
        $errLines = $buildOut | Where-Object { $_ -match 'error' } | Select-Object -First 10 |
            ForEach-Object { '   ' + $_.Replace($root + '\', '') }
        $problems += , (@('■ サイトの組み立て（ビルド）でエラーが出ました。公開できません。') + $errLines +
            '   → 直前に変えたページの書き方（特に先頭の --- で囲まれた部分）を確認してください。わからなければ管理者に連絡してください。')
    }
} else {
    $notices += , @('■ Hugo が見つからないため、サイトの組み立て確認を省略しました（公開はできます）。')
}

foreach ($n in $notices) {
    Write-Host ''
    foreach ($l in $n) { Write-Host $l -ForegroundColor Yellow }
}
if ($problems) {
    foreach ($pr in $problems) {
        Write-Host ''
        foreach ($l in $pr) { Write-Host $l -ForegroundColor Red }
    }
    Stop-WithMessage '上の問題を直してから、もう一度 git-push.bat を実行してください。何も公開していません。'
}
if (-not $notices) { Write-Host '   問題ありません。' -ForegroundColor Green }

# --- メモと確認 ---
Write-Host ''
$memo = Read-Host '変更内容のメモ（例: 作品ページ追加。空欄のままEnterでもOK）'
$answer = Read-Host '公開してよろしいですか？ (y = はい / n = やめる)'
if ($answer -notmatch '^(y|Y|ｙ|はい)$') {
    Write-Host '中止しました。何も公開していません。' -ForegroundColor Yellow
    Read-Host 'Enterキーで閉じます'
    exit 0
}

$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
$message = "更新 $stamp"
if ($memo) { $message = "$message : $memo" }
$msgFile = Join-Path $root '.git\PUBLISH_MSG'
[System.IO.File]::WriteAllText($msgFile, $message, (New-Object System.Text.UTF8Encoding $false))

# --- 他の人の更新を先に取り込む ---
Write-Host ''
Write-Host '最新の状態を確認しています...'
git pull --rebase --autostash --quiet
if ($LASTEXITCODE -ne 0) {
    Stop-WithMessage '他の人の更新と内容がぶつかりました。何も公開していません。管理者に連絡してください。'
}

# --- 新しい・変更した画像から撮影情報（GPS 位置情報など）を削除 ---
$imgs = (git -c core.quotepath=false ls-files -z -m -o --exclude-standard -- content) -split "`0" |
    Where-Object { $_ -match '\.(jpe?g|png)$' -and (Test-Path -LiteralPath $_) }
if ($imgs) {
    & (Join-Path $PSScriptRoot 'strip-metadata.ps1') -Path $imgs
}

# --- 記録して送信 ---
git add -A
git commit --quiet -F $msgFile
if ($LASTEXITCODE -ne 0) { Stop-WithMessage '変更の記録に失敗しました。管理者に連絡してください。' }

Write-Host 'GitHub に送信しています...'
git push --quiet
if ($LASTEXITCODE -ne 0) {
    Stop-WithMessage '送信に失敗しました。インターネット接続を確認して、もう一度実行してください。'
}

Write-Host ''
Write-Host '完了しました。2〜3分後に https://snu-o.com/ に反映されます。' -ForegroundColor Green
Write-Host '進み具合: https://github.com/kentng111/mysite/actions'
Write-Host ''
Read-Host 'Enterキーで閉じます'
