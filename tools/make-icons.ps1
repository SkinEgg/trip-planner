# 產生 App 圖示：從一張正方形原圖（2026-12-07 起用 ChatGPT 畫的通用版：青綠底、摺疊地圖＋定位針＋飛機）
# 用法：powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1 -Source <原圖.png>
#   icon-192／icon-512：圓角（電腦、瀏覽器分頁用）
#   apple-touch-icon：180 正方形滿版（iPhone 會自己裁圓角）
#   icon-maskable-512：原圖縮到 84% 放在底色上，主體留在 Android 圓形裁切的安全範圍（中間 80% 圓）內
param([Parameter(Mandatory = $true)][string]$Source)
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "icons"
New-Item -ItemType Directory -Force $out | Out-Null
$src = [System.Drawing.Image]::FromFile((Resolve-Path $Source))
# 底色：取原圖左上角的顏色
$probe = New-Object System.Drawing.Bitmap $src
$bgColor = $probe.GetPixel(4, 4); $probe.Dispose()

function New-Icon([int]$size, [string]$name, [string]$mode) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  if ($mode -eq "rounded") {
    # 先把原圖縮好，再用抗鋸齒的圓角路徑填上去
    $tmp = New-Object System.Drawing.Bitmap $size, $size
    $tg = [System.Drawing.Graphics]::FromImage($tmp)
    $tg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $tg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $tg.DrawImage($src, 0, 0, $size, $size); $tg.Dispose()
    $r = [int]($size * 0.22); $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $p.AddArc(0, 0, $r * 2, $r * 2, 180, 90); $p.AddArc($size - $r * 2, 0, $r * 2, $r * 2, 270, 90)
    $p.AddArc($size - $r * 2, $size - $r * 2, $r * 2, $r * 2, 0, 90); $p.AddArc(0, $size - $r * 2, $r * 2, $r * 2, 90, 90)
    $p.CloseFigure()
    $g.FillPath((New-Object System.Drawing.TextureBrush $tmp), $p)
    $tmp.Dispose()
  } elseif ($mode -eq "maskable") {
    $g.Clear($bgColor)
    $s = [int]($size * 0.84); $o = [int](($size - $s) / 2)
    $g.DrawImage($src, $o, $o, $s, $s)
  } else {
    $g.DrawImage($src, 0, 0, $size, $size)
  }
  $g.Dispose()
  $path = Join-Path $out $name
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  "{0}: {1} KB" -f $name, [math]::Round((Get-Item $path).Length / 1KB, 1)
}
New-Icon 192 "icon-192.png" "rounded"
New-Icon 512 "icon-512.png" "rounded"
New-Icon 180 "apple-touch-icon.png" "square"
New-Icon 512 "icon-maskable-512.png" "maskable"
$src.Dispose()
