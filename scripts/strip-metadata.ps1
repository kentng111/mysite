# =========================================================
#  画像から撮影情報（GPS 位置情報・カメラ情報・日時など）を取り除く
#  publish.ps1 から呼ばれます。直接実行する必要はありません。
#
#  ・JPEG: Exif / XMP / IPTC / コメントを削除。画像の向き（Orientation）だけ残す。
#          画質は変わらない（再圧縮しない）。色の情報（ICC）も残す。
#  ・PNG : eXIf と文字情報（tEXt / zTXt / iTXt）を削除。
#  使い方: strip-metadata.ps1 [-Path ファイル...]
#          -Path を省略すると content/ 内のすべての JPEG/PNG が対象。
# =========================================================
param([string[]]$Path)

$ErrorActionPreference = 'Stop'

function Read-U16([byte[]]$b, [int]$i, [bool]$le) {
    if ($le) { return [int]$b[$i] -bor ([int]$b[$i + 1] -shl 8) }
    return ([int]$b[$i] -shl 8) -bor [int]$b[$i + 1]
}
function Read-U32([byte[]]$b, [int]$i, [bool]$le) {
    if ($le) { return [long](Read-U16 $b $i $true) -bor ([long](Read-U16 $b ($i + 2) $true) -shl 16) }
    return ([long](Read-U16 $b $i $false) -shl 16) -bor [long](Read-U16 $b ($i + 2) $false)
}

# Exif の IFD0 から Orientation（1〜8）を読む。なければ 0
function Get-ExifOrientation([byte[]]$b, [int]$start, [int]$end) {
    try {
        $t = $start + 6                                   # "Exif\0\0" の後ろ＝TIFF ヘッダー
        if ($b[$t] -eq 0x49 -and $b[$t + 1] -eq 0x49) { $le = $true }
        elseif ($b[$t] -eq 0x4D -and $b[$t + 1] -eq 0x4D) { $le = $false }
        else { return 0 }
        $ifd = $t + [int](Read-U32 $b ($t + 4) $le)
        if ($ifd + 2 -gt $end) { return 0 }
        $n = Read-U16 $b $ifd $le
        for ($k = 0; $k -lt $n; $k++) {
            $e = $ifd + 2 + 12 * $k
            if ($e + 12 -gt $end) { break }
            if ((Read-U16 $b $e $le) -eq 0x0112) {
                $v = Read-U16 $b ($e + 8) $le
                if ($v -ge 1 -and $v -le 8) { return $v }
                return 0
            }
        }
    } catch { }
    return 0
}

# 向きだけを持つ最小の Exif（APP1 セグメント）
function New-OrientationApp1([int]$o) {
    return [byte[]](0xFF, 0xE1, 0x00, 0x22,
        0x45, 0x78, 0x69, 0x66, 0x00, 0x00,               # "Exif\0\0"
        0x4D, 0x4D, 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08,   # TIFF ヘッダー（ビッグエンディアン）
        0x00, 0x01,                                       # エントリ数 1
        0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, [byte]$o, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00)                           # 次の IFD なし
}

function Test-Prefix([byte[]]$b, [int]$i, [string]$s) {
    if ($i + $s.Length -gt $b.Length) { return $false }
    for ($k = 0; $k -lt $s.Length; $k++) { if ($b[$i + $k] -ne [byte][char]$s[$k]) { return $false } }
    return $true
}

# 戻り値: 新しいバイト列（変更がなければ $null）
function Remove-JpegMetadata([byte[]]$b) {
    if ($b.Length -lt 4 -or $b[0] -ne 0xFF -or $b[1] -ne 0xD8) { return $null }
    $out = New-Object System.IO.MemoryStream
    $out.Write($b, 0, 2)
    $changed = $false
    $p = 2
    while ($p -lt $b.Length) {
        if ($b[$p] -ne 0xFF) { return $null }             # 想定外の構造：触らない
        $m = $b[$p + 1]
        if ($m -eq 0xFF) { $p++; continue }               # 埋め草
        if ($m -eq 0xD9) {                                # EOI：ここで終わり（後ろの付加データは捨てる）
            $out.Write($b, $p, 2)
            if ($p + 2 -lt $b.Length) { $changed = $true }
            break
        }
        if (($m -ge 0xD0 -and $m -le 0xD7) -or $m -eq 0x01) { $out.Write($b, $p, 2); $p += 2; continue }
        if ($p + 4 -gt $b.Length) { return $null }
        $len = Read-U16 $b ($p + 2) $false
        $segEnd = $p + 2 + $len
        if ($segEnd -gt $b.Length) { return $null }
        $data = $p + 4

        $drop = $false
        if ($m -eq 0xE1) {                                # APP1: Exif / XMP
            $drop = $true
            if (Test-Prefix $b $data "Exif`0`0") {
                $o = Get-ExifOrientation $b $data $segEnd
                if ($o -gt 1) {
                    $a = New-OrientationApp1 $o
                    $out.Write($a, 0, $a.Length)
                    # すでに向きだけの Exif なら「変更なし」
                    $seg = New-Object byte[] ($segEnd - $p)
                    [Array]::Copy($b, $p, $seg, 0, $seg.Length)
                    if ([Convert]::ToBase64String($seg) -eq [Convert]::ToBase64String($a)) { $drop = $false; $p = $segEnd; continue }
                }
            }
        }
        elseif ($m -eq 0xED -or $m -eq 0xFE) { $drop = $true }           # APP13 (IPTC) / コメント
        elseif ($m -eq 0xE2 -and (Test-Prefix $b $data "MPF`0")) { $drop = $true }  # 付加画像の目次

        if ($drop) { $changed = $true } else { $out.Write($b, $p, $segEnd - $p) }
        $p = $segEnd

        if ($m -eq 0xDA) {                                # SOS：圧縮データを次のマーカーまでコピー
            $q = $p
            while ($true) {
                $q = [Array]::IndexOf($b, [byte]0xFF, $q)
                if ($q -lt 0 -or $q + 1 -ge $b.Length) { return $null }
                $n = $b[$q + 1]
                if ($n -eq 0x00 -or ($n -ge 0xD0 -and $n -le 0xD7) -or $n -eq 0xFF) { $q += 1; if ($n -ne 0xFF) { $q += 1 }; continue }
                break
            }
            $out.Write($b, $p, $q - $p)
            $p = $q
        }
    }
    if (-not $changed) { return $null }
    return $out.ToArray()
}

function Remove-PngMetadata([byte[]]$b) {
    $sig = [byte[]](0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
    if ($b.Length -lt 8) { return $null }
    for ($k = 0; $k -lt 8; $k++) { if ($b[$k] -ne $sig[$k]) { return $null } }
    $out = New-Object System.IO.MemoryStream
    $out.Write($b, 0, 8)
    $changed = $false
    $p = 8
    while ($p + 12 -le $b.Length) {
        $len = [int](Read-U32 $b $p $false)
        $type = [System.Text.Encoding]::ASCII.GetString($b, $p + 4, 4)
        $end = $p + 12 + $len
        if ($end -gt $b.Length) { return $null }
        if ($type -in @('eXIf', 'tEXt', 'zTXt', 'iTXt')) { $changed = $true }
        else { $out.Write($b, $p, $end - $p) }
        $p = $end
        if ($type -eq 'IEND') { break }
    }
    if (-not $changed) { return $null }
    return $out.ToArray()
}

$root = Split-Path -Parent $PSScriptRoot
if (-not $Path) {
    $Path = Get-ChildItem -LiteralPath (Join-Path $root 'content') -Recurse -File |
        Where-Object { $_.Extension -match '^\.(jpe?g|png)$' } | ForEach-Object { $_.FullName }
}

$count = 0
foreach ($f in $Path) {
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { continue }
    $full = (Resolve-Path -LiteralPath $f).ProviderPath
    $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
    try {
        $bytes = [System.IO.File]::ReadAllBytes($full)
        if ($ext -in @('.jpg', '.jpeg')) { $new = Remove-JpegMetadata $bytes }
        elseif ($ext -eq '.png') { $new = Remove-PngMetadata $bytes }
        else { continue }
        if ($new) {
            [System.IO.File]::WriteAllBytes($full, $new)
            $count++
            Write-Host ("   撮影情報を削除: {0}" -f $f)
        }
    } catch {
        Write-Host ("   撮影情報を削除できませんでした: {0}（{1}）" -f $f, $_.Exception.Message) -ForegroundColor Yellow
    }
}
if ($count -gt 0) { Write-Host ("   {0} 枚の画像から撮影情報（位置情報など）を削除しました。" -f $count) }
